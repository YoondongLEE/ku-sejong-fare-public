-- Run once after EVENT_SETUP.sql. No automatic opening or real mail.
begin;
alter table fare.fare_requests drop constraint fare_requests_status_check;
alter table fare.fare_requests add constraint fare_requests_status_check check(status in ('REVIEW','NEEDS_CHANGES','OPEN','RESERVED','REVEALED','SENT','RECEIVED','DISPUTED','UNMATCHED'));
create table fare.seen_images(obj uuid primary key,digest text not null);
alter table fare.seen_images enable row level security;
revoke all on fare.seen_images from public,anon,authenticated;
create index seen_images_digest on fare.seen_images(digest);
insert into fare.seen_images select obj,digest from fare.evidence where kind is not null and digest is not null;
create function fare.set_purge() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if old.deadline is not null and old.deadline<=clock_timestamp() and new.deadline is distinct from old.deadline then raise exception 'Already closed'; end if;
 new.purge:=new.deadline+interval '168 hours';
 return new;
end $$;
create trigger close_schedule before update of deadline on fare.events for each row execute function fare.set_purge();
create or replace function public.fare_api(who text,mail text,op text,b jsonb,extra boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
 e events; p profiles; f fare_requests; r reservations; v verifications; a attendance;
 n int:=(b->>'id')::int; u text; typ text:=b->>'kind'; objid uuid:=(b->>'obj')::uuid;
 ok boolean; admin_ok boolean; accepting boolean; matching boolean; result jsonb; item jsonb; cost bigint:=0; remaining bigint; schedule_ok boolean; ended boolean;
 why text:=nullif(trim(left(b->>'reason',150)),''); newstate text; stamp timestamptz;
begin
 -- Single event. Serialize mutations, including expiry, before checking the clock.
 if op in ('summary','me','offers') then select * into e from events;
 else select * into e from events for update; end if;
 stamp:=clock_timestamp();
 ended:=e.deadline is not null and stamp>=e.deadline;
 schedule_ok:=e.starts is not null and e.cap is not null and e.venue is not null and e.notice is not null
   and nullif(trim(e.policy),'') is not null and e.contact is not null
   and ((e.deadline is null and e.purge is null) or
    (e.deadline is not null and e.purge is not null and e.starts<e.deadline and e.deadline<e.purge))
   and (e.closes is null or (e.starts<e.closes and (e.deadline is null or e.closes<=e.deadline)));
 accepting:=schedule_ok and e.intake and stamp>=e.starts and not ended and (e.closes is null or stamp<=e.closes);
 matching:=schedule_ok and e.booking and stamp>=e.starts and not ended;
 result:=jsonb_build_object('registration',coalesce(e.intake and not ended and schedule_ok,false),'ended',ended,'screenVersion',1,'intake',accepting,'booking',matching,'sharing',e.sharing,'cap',e.cap,'starts',e.starts,'closes',e.closes,'deadline',e.deadline,'purge',e.purge,'venue',e.venue,'notice',e.notice,'contact',e.contact,'policy',e.policy,
 'total',(select coalesce(sum(amount),0) from fare_requests where status='RECEIVED'),
 'count',(select count(*) from fare_requests where status='RECEIVED'),
 'waiting',(select count(*) from fare_requests where status='OPEN' and not ended));
 if op='summary' then return result; end if;
 if op='retry' and who is null and extra then
  update deletion_jobs set due=stamp where failures>0;return '{}';
 end if;
 if op='expire' and extra and who is null then
  if ended then
   update events set intake=false,booking=false where id=1 and (intake or booking);
   update fare_requests set status='UNMATCHED' where status in ('OPEN','REVIEW','NEEDS_CHANGES');
  end if;
  with ended as (update reservations set active=false where active and seen is null and expires<=stamp returning req)
  update fare_requests set status=case when ended then 'UNMATCHED' else 'OPEN' end where status='RESERVED' and id in(select req from ended);
  return '{}';
 end if;
 if who is null and extra and op='clean' then
  if stamp>=e.purge then
   update events set intake=false,booking=false,sharing=false where id=1;
   delete from payout_accounts;
   update evidence set blocked=true where not blocked;
   delete from seen_images;
   insert into deletion_jobs select obj from evidence on conflict do nothing;
   update verifications set details=null,member=null,reason=null where details is not null or member is not null or reason is not null;
   update attendance set reason=null where reason is not null;
   update fare_requests set legs=null,reason=null where legs is not null or reason is not null;
   update profiles set member=null where member is not null;
  end if;
  return coalesce((select jsonb_agg(obj) from (select obj from deletion_jobs where due<=stamp order by due limit 25) j),'[]');
 elsif who is null and extra and op='deleted' then
  if (b->>'ok')::boolean then delete from deletion_jobs where obj=objid and due<=stamp; delete from evidence where obj=objid and blocked;
  else update deletion_jobs set failures=failures+1,due=stamp+interval '5 minutes' where obj=objid; end if;
  return '{}';
 end if;
 if who is null or mail is null or stamp>=e.purge then raise exception '403'; end if;
 if not schedule_ok and not (op='me' and extra and exists(select from profiles where uid=who and email_key=mail and role='admin')) then raise exception '403'; end if;
 if ended and op in ('stage','join','verify','attendance','request','review','pause') then raise exception '403'; end if;
 if op='join' and e.intake and b->>'role' in ('student','alumni') and not ended then
  insert into profiles(uid,email_key,role) values(who,mail,b->>'role') on conflict do nothing;
 end if;
 select * into p from profiles where uid=who;
 if not found then if op='me' then return result; end if; raise exception '403'; end if;
 if p.email_key<>mail or (p.role='admin' and not extra) then raise exception '403'; end if;
 admin_ok:=p.role='admin' and extra;
 select * into v from verifications where owner=who;
 select * into a from attendance where owner=who;
 ok:=coalesce(v.status='APPROVED',false);
 if op in ('me','offers') then
  if op='offers' and not(p.role='alumni' and ok) then raise exception '403';end if;
  result:=result||jsonb_build_object('role',p.role,'verification',v.status,'reason',v.reason,'attendance',a.status,'feedback',a.reason,'message',(select message from notifications where owner=who),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'direction',q.direction,'amount',q.amount,'status',q.status,'reason',case when q.owner=who then q.reason end,'methods',(select string_agg(x->>'method',' · ') from jsonb_array_elements(q.legs) x),'rid',z.id,'expires',z.expires,'consent',c.rid is not null,'alias',left(z.id::text,6)) order by q.id desc)
   from fare_requests q left join reservations z on z.req=q.id and (z.active or q.status='RECEIVED' and z.seen is not null and not exists(select from disputes d where d.rid=z.id and resolved='unpaid')) left join consents c on c.rid=z.id
   where q.owner=who or z.sponsor=who or (op='offers' and not ended and q.status='OPEN')),'[]'));
  if admin_ok then
   result:=result||jsonb_build_object('uploads',e.uploads,'budget',e.budget,'flags',jsonb_build_array(e.intake,e.booking,e.sharing),
   'jobs',(select count(*) from deletion_jobs),'failed',(select count(*) from deletion_jobs where failures>0),
   'queue',coalesce((select jsonb_agg(to_jsonb(t)-'owner'||jsonb_build_object('files',(select jsonb_agg(m.obj) from evidence m where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked),
   'duplicate',exists(select from evidence m join seen_images h on m.digest=h.digest and m.obj<>h.obj where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked)) order by t.created)
   from (
    select 'verify' kind,x.owner,y.id ref,null::int id,x.created,x.details||jsonb_build_object('role',y.role,'known',x.member is not null,'conflict',exists(select from profiles h where h.member=x.member)) details from verifications x join profiles y on y.uid=x.owner where x.status='REVIEW'
    union all select 'attendance',x.owner,y.id,null,x.created,null from attendance x join profiles y on y.uid=x.owner where x.status='REVIEW'
    union all select 'request',x.owner,y.id,x.id,x.created,jsonb_build_object('legs',x.legs,'direction',x.direction,'amount',x.amount,'status',x.status,'rid',z.id) from fare_requests x join profiles y on y.uid=x.owner left join reservations z on z.req=x.id and z.active where x.status in ('REVIEW','DISPUTED','REVEALED','SENT')
   ) t),'[]'));
  end if;
  return result;
 end if;

 if (select count(*) from audit_log where actor=who and created>stamp-interval '1 minute')>=60 then raise exception '429';end if;
 insert into audit_log values(who,(b->>'key')::uuid,op,coalesce(b->>'rid',b->>'ref',n::text),stamp) on conflict do nothing;
 if not found then return '{"repeat":true}';end if;
 if op='file' and admin_ok and exists(select from evidence where obj=objid and not blocked) then return to_jsonb(objid); end if;
 if op='join' then return '{}';end if;
 if op='read' then delete from notifications where owner=who;return '{}';end if;
 if op='pause' and admin_ok then
  update events set intake=coalesce((b->>'intake')::boolean,intake),booking=coalesce((b->>'booking')::boolean,booking),sharing=coalesce((b->>'sharing')::boolean,sharing);
  return '{}';
 end if;
 if op='stage' then
  if not e.intake or not ((accepting and p.role='student') or (p.role='alumni' and not ended) or (p.role='student' and stamp<e.starts)) then raise exception '403';end if;
  if e.uploads>=e.budget or (select count(*) from audit_log where actor=who and action='stage')>24 then raise exception '429';end if;
  update events set uploads=uploads+1;
  insert into evidence(obj,owner,digest,blocked) values(objid,who,b->>'digest',true);
  insert into deletion_jobs(obj,due) values(objid,stamp+interval '15 minutes');
  return '{}';
 end if;
 if op in ('verify','attendance','request') then
  if coalesce(jsonb_array_length(b->'files'),0) not between 1 and 3 or (op<>'request' and jsonb_array_length(b->'files')<>1) then raise exception '422';end if;
  n:=null;
  if op='verify' and e.intake and not ended and not ok and coalesce(v.status,'')<>'REVIEW' and (p.role='alumni' or b->>'member' is not null) then
   insert into verifications values(who,'REVIEW',b->'details',b->>'member',null,stamp)
   on conflict(owner) do update set status='REVIEW',details=excluded.details,member=excluded.member,reason=null,created=stamp;
  elsif op='attendance' and accepting and ok and p.role='student' and coalesce(a.status,'') in ('','NEEDS_CHANGES') then
   insert into attendance values(who,'REVIEW',null,stamp) on conflict(owner) do update set status='REVIEW',reason=null,created=stamp;
  elsif op='request' and accepting and ok and p.role='student' and a.status='APPROVED' and jsonb_array_length(b->'legs')=jsonb_array_length(b->'files') then
   for item in select * from jsonb_array_elements(b->'legs') loop
    if not coalesce(jsonb_typeof(item->'won')='number' and item->>'won' ~ '^[1-9][0-9]{0,7}$' and item->>'method' in ('기차','버스','지하철','택시') and length(trim(item->>'route')) between 2 and 80,false) then raise exception '422';end if;
    cost:=cost+(item->>'won')::int;
   end loop;
   -- The event row lock above serializes both directions. Returned requests release capacity.
   select e.cap-coalesce(sum(q.amount),0) into remaining from fare_requests q
    where q.owner=who and q.direction<>(b->>'direction') and q.status<>'NEEDS_CHANGES';
   if remaining<=0 then raise exception '409'; end if;
   insert into fare_requests(owner,direction,legs,amount,status) values(who,b->>'direction',b->'legs',least(cost,remaining),'REVIEW')
    on conflict(owner,direction) do update set status='REVIEW',legs=excluded.legs,amount=excluded.amount,reason=null,created=stamp where fare_requests.status='NEEDS_CHANGES' returning id into n;
   if n is null then raise exception '409';end if;
   insert into payout_accounts values(n,b->>'cipher');
  else raise exception '409';end if;
  for objid in select value::uuid from jsonb_array_elements_text(b->'files') loop
   update evidence set kind=op,req=n,blocked=false where obj=objid and owner=who and kind is null and created>stamp-interval '12 minutes';
   if not found then raise exception '403';end if;
   insert into seen_images(obj,digest) select obj,digest from evidence where obj=objid and digest is not null on conflict do nothing;
   delete from deletion_jobs where obj=objid;
  end loop;
  return '{}';
 end if;
 if op='review' and admin_ok then
  select uid into u from profiles where id=(b->>'ref')::uuid;
  newstate:=case when b->>'approve'='true' then 'APPROVED' else 'NEEDS_CHANGES' end;
  if newstate='NEEDS_CHANGES' and why is null then raise exception '422';end if;
  if why='AUTO_OCR_V1' and newstate='APPROVED' then
   if exists(select from evidence m join seen_images h on m.digest=h.digest and m.obj<>h.obj
    where m.owner=u and m.kind=typ and m.req is not distinct from n and not m.blocked)
    or not exists(select from evidence where owner=u and kind=typ and req is not distinct from n and not blocked and digest is not null)
    then raise exception '409'; end if;
   update audit_log set action='ocr_approve' where actor=who and k=(b->>'key')::uuid;
   why:=null;
  end if;
  if typ='verify' then
   n:=null;
   if newstate='APPROVED' and exists(select from verifications where owner=u and member is not null and member is distinct from (b->>'check_member')) then raise exception '422';end if;
   if newstate='APPROVED' then update profiles set member=(select member from verifications where owner=u) where uid=u;end if;
   update verifications set status=newstate,details=null,member=null,reason=why where owner=u and status='REVIEW' and created=(b->>'created')::timestamptz;
  elsif typ='attendance' then
   n:=null;
   update attendance set status=newstate,reason=why where owner=u and status='REVIEW' and created=(b->>'created')::timestamptz;
  elsif typ='request' then
   update fare_requests set status=case when newstate='APPROVED' then 'OPEN' else newstate end,reason=why where owner=u and id=n and status='REVIEW' and created=(b->>'created')::timestamptz;
  else raise exception '422';end if;
  if not found then raise exception '409';end if;
  if typ<>'request' or newstate<>'APPROVED' then perform block_files(u,typ,n);delete from payout_accounts where req=n;end if;
  perform notify_user(u,case when newstate='APPROVED' then '심사가 완료되었습니다.' else '보완 요청이 있습니다.' end);
  return '{}';
 end if;
 select * into f from fare_requests where id=n for update;
 if not found then raise exception '409';end if;
 if op='reserve' and matching and p.role='alumni' and ok and f.status='OPEN' then
  insert into reservations(req,sponsor,expires) values(n,who,stamp+interval '15 minutes');
  newstate:='RESERVED';
 else
  select * into r from reservations where req=n and active and id=(b->>'rid')::uuid for update;
  if not found or not (admin_ok or (ok and who in(f.owner,r.sponsor))) then raise exception '403';end if;
  if f.status='RESERVED' and r.seen is null and stamp<r.expires then
   if op='consent' and who=f.owner then
    insert into consents values(r.id,stamp) on conflict do nothing; newstate:='RESERVED';
   elsif op='cancel' and not admin_ok then newstate:='OPEN';
   elsif op='reveal' and who=r.sponsor and e.sharing and exists(select from consents where rid=r.id) then
    update reservations set seen=stamp where id=r.id; newstate:='REVEALED';
   end if;
  elsif f.status='REVEALED' and op='reveal' and who=r.sponsor and e.sharing then newstate:='REVEALED';
  elsif f.status='REVEALED' and op='sent' and who=r.sponsor then newstate:='SENT';
  elsif f.status in ('SENT','REVEALED') and op='dispute' then
   insert into disputes(rid) values(r.id);newstate:='DISPUTED';
  elsif f.status='DISPUTED' and admin_ok and op='unpaid' and b->>'both'='true' then
   update disputes set resolved='unpaid' where rid=r.id;newstate:='OPEN';
  elsif f.status in ('SENT','REVEALED','DISPUTED') and who=f.owner and op='receive' then
   update disputes set resolved='paid' where rid=r.id;
   newstate:='RECEIVED';delete from payout_accounts where req=n;perform block_files(f.owner,'request',n);
  end if;
  if newstate is null then raise exception '409';end if;
  if newstate in ('OPEN','RECEIVED') then update reservations set active=false where id=r.id;end if;
  if who<>r.sponsor then perform notify_user(r.sponsor,'후원 상태가 변경되었습니다.');end if;
 end if;
 if who<>f.owner then perform notify_user(f.owner,'내 요청 상태가 변경되었습니다.');end if;
 if ended and newstate='OPEN' then newstate:='UNMATCHED'; end if;
 update fare_requests set status=newstate where id=n;
 if op='reveal' then return jsonb_build_object('cipher',(select cipher from payout_accounts where req=n));end if;
 return '{}';
end $$;
revoke all on function public.fare_api(text,text,text,jsonb,boolean) from public,anon,authenticated;
revoke execute on function public.fare_api(text,text,text,jsonb,boolean) from service_role;
commit;
select 'OK' as review_setup, intake, booking, sharing, deadline, purge from fare.events where id=1;
