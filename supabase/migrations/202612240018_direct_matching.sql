-- Direct matching. Never publish legacy evidence, profile data or private route text in summary.
begin;
set local lock_timeout='4s';
alter table fare.fare_requests add column if not exists posting jsonb,
 add column if not exists reported boolean not null default false;
alter table fare.refund_acceptances add column if not exists publication text;
alter table fare.evidence add column if not exists slot smallint;
alter table fare.reservations add column if not exists posting jsonb;
create table if not exists fare.request_reports(
 id uuid primary key default gen_random_uuid(),
 req int not null references fare.fare_requests(id) on delete cascade,
 reporter text not null references fare.profiles(uid),
 category text not null check(category in ('amount','repeat','route','other')),
 detail text not null check(length(detail)<=70),
 created timestamptz not null default now(),
 resolution text check(resolution in ('dismiss','remove')),
 resolved_at timestamptz
);
create unique index if not exists request_report_active on fare.request_reports(req) where resolution is null;
alter table fare.request_reports enable row level security;
revoke all on fare.request_reports from public, anon, authenticated, service_role;

-- Only specifically submitted public fields can enter either list.
create or replace function fare.public_note(b jsonb) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare
 dept text := nullif(trim(b->>'department'),'');
 cohort text := nullif(b->>'cohort','');
 msg text := nullif(trim(b->>'message'),'');
begin
 if dept is not null and (jsonb_typeof(b->'department')<>'string' or length(dept)>50 or dept !~ '[가-힣A-Za-z]' or dept ~ '[[:cntrl:]]|[0-9]([ .-]*[0-9]){3}|@|://|www\.') then raise exception '422'; end if;
 if cohort is not null and (jsonb_typeof(b->'cohort')<>'string' or cohort !~ '^[0-9]{2}$') then raise exception '422'; end if;
 if msg is not null and (jsonb_typeof(b->'message')<>'string' or length(msg)>120
    or msg ~ '[[:cntrl:]]|[0-9]([ .-]*[0-9]){5}|@|://|www\.') then raise exception '422'; end if;
 return nullif(jsonb_strip_nulls(jsonb_build_object('message',msg,'department',dept,'cohort',cohort)),'{}'::jsonb);
end $$;
revoke all on function fare.public_note(jsonb) from public, anon, authenticated, service_role;

do $upgrade$
declare
 def text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 guard_def text := pg_get_functiondef('public.fare_guard(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(def,'fare.request_reports')>0 then return; end if;
 if strpos(def,'''publicLists''')=0 then raise exception 'Apply home lists first'; end if;
 -- No prior submission granted consent to display a receipt.
 if exists(select from fare.fare_requests where status='REVIEW') or exists(select from fare.attendance where status='REVIEW') then raise exception 'Pending legacy requests require separate handling'; end if;
 for original,replacement in values
 ($q$if op in ('verify','attendance','request') then$q$,
  $q$if op='attendance' then raise exception '403'; end if;
 if op='request' and ((b->>'publication') is distinct from 'direct-v1'
    or nullif(trim(b->>'department'),'') is null or nullif(b->>'cohort','') is null
    or jsonb_typeof(b->'legs') is distinct from 'array' or jsonb_array_length(b->'legs') not between 1 and 3)
   then raise exception '422'; end if;
 if op in ('verify','request') then$q$),
 ($q$coalesce(jsonb_array_length(b->'files'),0) not between 1 and 3$q$,
  $q$coalesce(jsonb_array_length(b->'files'),0) not between 1 and 4$q$),
 ($q$and a.status='APPROVED' and jsonb_array_length(b->'legs')=jsonb_array_length(b->'files')$q$,
  $q$and jsonb_array_length(b->'legs')+1=jsonb_array_length(b->'files')$q$),
 ($q$update evidence set kind=op,req=n,blocked=false$q$,
  $q$update evidence set kind=op,req=n,blocked=false,slot=case when op='request' then
     (select pos-1 from jsonb_array_elements_text(b->'files') with ordinality as files(file_id,pos) where file_id=objid::text) end$q$),
 ($q$if op='file' and admin_ok and exists(select from evidence where obj=objid and not blocked) then$q$,
  $q$if op='proof' then
   if p.role is distinct from 'alumni' or not ok or matching is not true then raise exception '403'; end if;
   select m.obj into objid from evidence m join fare_requests q on q.id=m.req and q.owner=m.owner
    where q.id=n and q.status='OPEN' and not q.reported and m.kind='request' and not m.blocked
      and m.slot=(b->>'slot')::int;
   if not found then raise exception '409';end if;
   return to_jsonb(objid);
 end if;
 if op='file' and admin_ok and exists(select from evidence m where m.obj=objid and not m.blocked
  and (m.kind='verify' or (m.kind='request' and exists(select from fare_requests q where q.id=m.req and (q.reported or q.status='DISPUTED'))))) then$q$),
 ($q$where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked$q$,
  $q$where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked
    and (t.kind='verify' or t.details->>'status'='DISPUTED')$q$),
 ($q$if op in ('request','reserve') and ($q$,$q$if op='request' and ($q$),
 ($q$least(cost,remaining),'REVIEW',stamp$q$,$q$least(cost,remaining),'OPEN',stamp$q$),
 ($q$do update set status='REVIEW',legs=excluded.legs$q$,$q$do update set status='OPEN',legs=excluded.legs$q$),
 ($q$insert into payout_accounts values(n,b->>'cipher');$q$,
  $q$update fare_requests set posting=fare.public_note(b),reported=false where id=n;
   insert into payout_accounts values(n,b->>'cipher');$q$),
 ($q$insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at)
   select who,(b->>'key')::uuid,n,q.amount,'refund-v1',stamp$q$,
  $q$insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at,publication)
   select who,(b->>'key')::uuid,n,q.amount,'refund-v1',stamp,b->>'publication'$q$),
 ($q$if typ='request' and newstate='APPROVED' and (b->'usageChecked') is distinct from 'true'::jsonb then raise exception '422';end if;$q$,
  $q$if typ is distinct from 'verify' then raise exception '403';end if;$q$),
 ($q$elsif typ='request' then
   update fare_requests set status=case when newstate='APPROVED' then 'OPEN' else newstate end,reason=why where owner=u and id=n and status='REVIEW' and created=(b->>'created')::timestamptz;$q$,''),
 ($q$if typ<>'request' or newstate<>'APPROVED' then perform block_files(u,typ,n);delete from payout_accounts where req=n;end if;$q$,
  $q$perform block_files(u,typ,n);$q$),
 ($q$where x.status in ('REVIEW','DISPUTED','REVEALED','SENT')$q$,
  $q$where x.status in ('DISPUTED','REVEALED','SENT')$q$),
 ($q$if op='reserve' and matching and p.role='alumni' and ok and f.status='OPEN' then$q$,
  $q$if op='report' then
   if not ok or p.role not in ('student','alumni') or f.owner=who then raise exception '403'; end if;
   if f.reported or not (f.status='RECEIVED' or (f.status='OPEN' and not ended)) then raise exception '409'; end if;
   if coalesce(b->>'category','') not in ('amount','repeat','route','other') or
      length(coalesce(b->>'detail',''))>70 or (b->>'category'='other' and nullif(trim(b->>'detail'),'') is null)
      then raise exception '422'; end if;
   if exists(select from fare.request_reports h where h.req=n and h.reporter=who and h.created>=f.created) then raise exception '409'; end if;
   insert into fare.request_reports(req,reporter,category,detail,created)
     values(n,who,b->>'category',trim(coalesce(b->>'detail','')),stamp);
   update fare_requests set reported=true where id=n;
   perform notify_user(f.owner,'신청에 신고가 접수되어 운영자가 확인 중입니다.');
   return '{}';
 elsif op='resolveReport' then
   if not admin_ok then raise exception '403'; end if;
   if not f.reported or coalesce(b->>'resolution','') not in ('dismiss','remove') then raise exception '409'; end if;
   update fare.request_reports set resolution=b->>'resolution',resolved_at=stamp
    where req=n and id=(b->>'reportId')::uuid and resolution is null;
   if not found then raise exception '409'; end if;
   if b->>'resolution'='dismiss' then
     update fare_requests set reported=false where id=n;
   elsif f.status='OPEN' and not ended then
     perform block_files(f.owner,'request',n);
     delete from payout_accounts where req=n;
     update fare_requests set reported=false,status='NEEDS_CHANGES',posting=null,reason='신고 확인 후 게시가 중단됐습니다. 증빙과 내용을 확인하고 다시 신청하세요.' where id=n;
   else
     -- Never unwind a confirmed payment or let it be booked again.
     update fare_requests set posting=null,reported=false where id=n;
     update reservations set posting=null where req=n;
   end if;
   perform notify_user(f.owner,'신청 신고 처리가 끝났습니다. 내 요청을 확인해 주세요.');
   return '{}';
 end if;
 if op='reserve' and f.reported then raise exception '409'; end if;
 if op='reserve' and matching and p.role='alumni' and ok and f.status='OPEN' then$q$),
 ($q$insert into reservations(req,sponsor,expires) values(n,who,stamp+interval '15 minutes') returning * into r;
  insert into refund_acceptances(actor,action_key,req,rid,amount,version,accepted_at)
  values(who,(b->>'key')::uuid,n,r.id,f.amount,'refund-v1',stamp);$q$,
  $q$insert into reservations(req,sponsor,expires,posting) values(n,who,stamp+interval '15 minutes',fare.public_note(b-'cohort'-'department'));$q$),
 ($q$where status='OPEN' and not ended$q$,$q$where status='OPEN' and not reported and not ended$q$),
 ($q$req.status='OPEN' and not ended$q$,$q$req.status='OPEN' and not req.reported and not ended$q$),
 ($q$op='offers' and not ended and q.status='OPEN'$q$,$q$op='offers' and not ended and q.status='OPEN' and not q.reported$q$),
 ($q$as item_row$q$,
  $q$||case when req.reported then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
         'studentPost',req.posting,
         'sponsorPost',case when req.status='RECEIVED' then (select z.posting from reservations z where z.req=req.id
           and z.seen is not null and not exists(select from disputes d where d.rid=z.id and d.resolved='unpaid')
           order by z.seen desc limit 1) end)) end as item_row$q$),
 ($q$'rid',z.id,'expires',z.expires$q$,
  $q$'studentPost',q.posting,'sponsorPost',z.posting,'reported',q.reported,
     'legs',q.legs,'proofCount',case when op='offers' and matching and q.status='OPEN' and not q.reported then
       (select count(*) from evidence m where m.req=q.id and m.kind='request' and m.slot is not null and not m.blocked) end,'rid',z.id,'expires',z.expires$q$),
 ($q$'uploads',e.uploads,'budget',e.budget$q$,
  $q$'reports',coalesce((select jsonb_agg(jsonb_build_object(
       'reportId',h.id,'id',h.req,'category',h.category,'detail',h.detail,'created',h.created,
       'amount',q.amount,'direction',q.direction,'status',q.status,'legs',q.legs,'studentPost',q.posting,
       'sponsorPost',(select z.posting from reservations z where z.req=h.req and z.seen is not null order by z.seen desc limit 1),
       'files',(select jsonb_agg(m.obj) from evidence m where m.req=h.req and m.kind='request' and not m.blocked))
       order by h.created) from fare.request_reports h join fare_requests q on q.id=h.req where h.resolution is null),'[]'::jsonb),
    'uploads',e.uploads,'budget',e.budget$q$),
 ($q$perform fare.freeze_report();$q$,
  $q$update fare_requests set posting=null where posting is not null;
   update reservations set posting=null where posting is not null;
   delete from fare.request_reports where stamp>=e.purge;
   perform fare.freeze_report();$q$)
 loop
  if strpos(def,original)=0 then raise exception 'Unexpected fare API: %',left(original,55);end if;
  def:=replace(def,original,replacement);
 end loop;
 execute def;
 for original,replacement in values
 ($q$'batch','file','approveQuota'$q$,$q$'batch','file','proof','approveQuota'$q$),
 ($q$jsonb_array_length(sizes) not between 1 and 3$q$,$q$jsonb_array_length(sizes) not between 1 and 4$q$),
 ($q$elsif op='file' then$q$,$q$elsif op in ('file','proof') then$q$),
 ($q$public.fare_api(who,mail,'file',b,extra)$q$,$q$public.fare_api(who,mail,op,b,extra)$q$)
 loop
   if strpos(guard_def,original)=0 then raise exception 'Unexpected guard: %',left(original,45); end if;
   guard_def:=replace(guard_def,original,replacement);
 end loop;
 execute guard_def;
end $upgrade$;
commit;
select 'DIRECT_MATCHING_READY' as result;
