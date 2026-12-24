-- Roll out disabled. Only service_role can claim evidence. No OCR text is stored.
begin;
set local lock_timeout='3s';
create table fare.scan_state(
 id int primary key check(id=1), enabled bool not null default false,
 attempts int not null default 0, approved int not null default 0,
 last_seen timestamptz, stop_at timestamptz not null default now()+interval '80 days'
);
insert into fare.scan_state(id) values(1);
create table fare.scan_work(
 obj uuid primary key references fare.evidence(obj) on delete cascade,
 lease uuid unique, expires timestamptz, tries int not null, issue text
);
alter table fare.scan_state enable row level security;
alter table fare.scan_work enable row level security;
revoke all on fare.scan_state,fare.scan_work from public,anon,authenticated,service_role;

create view fare.scan_pending as
select p.id as ref,t.kind,t.id,t.created,t.details,files.ids,files.duplicate,files.obj
from (
 select 'verify' kind,v.owner,null::int id,v.created,v.details||jsonb_build_object('known',v.member is not null,'role',u.role,
 'conflict',exists(select from fare.profiles h where h.member=v.member)) details
 from fare.verifications v join fare.profiles u on v.owner=u.uid where v.status='REVIEW'
 union all select 'attendance',a.owner,null,a.created,null from fare.attendance a where a.status='REVIEW'
 union all select 'request',r.owner,r.id,r.created,jsonb_build_object('legs',r.legs,'status',r.status)
 from fare.fare_requests r where r.status='REVIEW'
) t join fare.profiles p on p.uid=t.owner
cross join lateral (
 select array_agg(m.obj order by m.obj) ids,(array_agg(m.obj order by m.obj))[1] obj,
 bool_or(m.digest is null or exists(select from fare.seen_images h where h.digest=m.digest and h.obj<>m.obj)) duplicate
 from fare.evidence m where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked
) files where files.obj is not null;
revoke all on fare.scan_pending from public,anon,authenticated,service_role;

create function public.fare_ocr(actor_uid text,action_name text,payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
 e events; c scan_state; person profiles; q scan_pending; w scan_work;
 stamp timestamptz; ticket uuid; f uuid; res jsonb; reason text;
begin
 select * into e from events where id=1 for update;
 select * into c from scan_state where id=1 for update;
 select * into person from profiles where uid=actor_uid and role='admin';
 if not found or c.id is null or e.id is null then raise exception '403';end if;
 stamp:=clock_timestamp();
 if action_name='status' then
   return to_jsonb(c)||jsonb_build_object('limit',least(e.budget,6000),
    'issues',coalesce((select jsonb_object_agg(s.obj,s.issue) from scan_work s
       join evidence m on m.obj=s.obj where s.issue is not null and not m.blocked),'{}'));
 end if;
 if action_name='switch' then
   if jsonb_typeof(payload->'enabled') is distinct from 'boolean' then raise exception '422';end if;
   if (payload->>'enabled')::boolean and (stamp>=e.deadline or stamp>=c.stop_at or c.attempts>=least(6000,e.budget))
    then raise exception '409';end if;
   update scan_state set enabled=(payload->>'enabled')::boolean where id=1;
   update scan_work set lease=null,expires=null where lease is not null;
   return '{}';
 end if;
 if action_name='take' then
   update scan_state set last_seen=stamp where id=1;
 end if;
 if not c.enabled or not e.intake or stamp>=c.stop_at or stamp>=e.deadline or stamp>=e.purge or
    exists(select from r2_limits where lock_id is not null) then return '{}';end if;
 if action_name='take' then
   if c.attempts>=least(e.budget,6000) then return '{}';end if;
   update scan_work set issue='판독 시간 초과',lease=null where expires<=stamp and tries>=2 and issue is null;
   select t.* into q from scan_pending t left join scan_work s on s.obj=t.obj
    where s.issue is null and (s.lease is null or s.expires<=stamp) order by t.created,t.obj limit 1;
   if not found then return '{}';end if;
   if c.attempts+cardinality(q.ids)>least(e.budget,6000) then
     update scan_state set enabled=false where id=1; return '{}'; end if;
   if q.duplicate or coalesce((q.details->>'conflict')::boolean,false) then reason:='중복 의심';
   elsif q.kind='verify' and not (q.details->>'known')::boolean then reason:='학번 직접 확인 필요';
   elsif cardinality(q.ids) not between 1 and 3 then reason:='증빙 구성 확인 필요'; end if;
   if reason is not null then
     insert into scan_work(obj,tries,issue) values(q.obj,0,reason)
     on conflict(obj) do update set issue=excluded.issue,lease=null;
     return '{"skip":true}';
   end if;
   foreach f in array q.ids loop
     res:=public.fare_guard(person.uid,person.email_key,'file',jsonb_build_object('obj',f,'key',gen_random_uuid()),true);
     if res->>'blocked'='true' then return '{}'; end if;
     if res is distinct from to_jsonb(f) then raise exception '403';end if;
   end loop;
   ticket:=gen_random_uuid();
   insert into scan_work(obj,lease,expires,tries) values(q.obj,ticket,stamp+interval '120 seconds',1)
    on conflict(obj) do update set lease=excluded.lease,expires=excluded.expires,tries=scan_work.tries+1;
   update scan_state set attempts=attempts+cardinality(q.ids) where id=1;
   return jsonb_build_object('lease',ticket,'files',q.ids);
 end if;
 select * into w from scan_work where lease=(payload->>'lease')::uuid and expires>stamp and issue is null;
 if not found then return '{}';end if;
 select * into q from scan_pending where obj=w.obj;
 if not found then return '{}';end if;
 if action_name='context' then return to_jsonb(q); end if;
 if action_name<>'finish' then raise exception '403';end if;
 reason:=nullif(left(payload->>'issue',120),'');
 if q.duplicate or coalesce((q.details->>'conflict')::boolean,false) then reason:='중복 의심';end if;
 if payload->>'failed'='true' then
   if w.tries<2 then return '{}';end if;
   reason:='서버 판독 실패';
 end if;
 if reason is null and (payload->'matched')='true'::jsonb then
   begin
     perform public.fare_guard(person.uid,person.email_key,'review',
       jsonb_build_object('key',gen_random_uuid(),'kind',q.kind,'ref',q.ref,'id',q.id,'created',q.created,
          'approve',true,'usageChecked',q.kind='request','reason','AUTO_OCR_V2','check_member',payload->>'check_member'),true);
     update scan_state set approved=approved+1 where id=1;
   exception when unique_violation then reason:='학번 중복 확인 필요';
   when raise_exception then
     if sqlerrm not in ('409','422') then raise;end if;
     reason:='학번 또는 신청 상태 확인 필요';
   end;
 elsif reason is null then raise exception '422';end if;
 update scan_work set issue=reason,lease=null where obj=w.obj;
 return '{}';
end $$;
revoke all on function public.fare_ocr(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.fare_ocr(text,text,jsonb) to service_role;
commit;
select 'WORKER_READY' result,enabled,attempts from fare.scan_state;
