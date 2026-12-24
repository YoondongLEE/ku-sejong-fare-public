create schema fare;
revoke all on schema fare from public,anon,authenticated;
set search_path= fare,pg_catalog;
create table events (
 id int primary key check(id=1), starts timestamptz, closes timestamptz, deadline timestamptz, purge timestamptz,
 notice text, venue text, contact text, policy text, cap int check(cap between 1 and 1000000),
 intake boolean default false, booking boolean default false, sharing boolean default false,
 uploads int default 0, budget int default 6000
);
insert into events(id) values(1);
create table profiles(uid text primary key, id uuid unique default gen_random_uuid(), email_key text not null,
 role text not null check(role in ('student','alumni','admin')), member text unique);
create table verifications(owner text primary key references profiles, status text not null, details jsonb, member text, reason text, created timestamptz default now());
create table attendance(owner text primary key references profiles,status text not null,reason text,created timestamptz default now());
create table fare_requests(id serial primary key,owner text references profiles not null, direction text not null check(direction in ('오는 길','귀가')), unique(owner,direction),
 legs jsonb,amount int not null check(amount>0),status text not null check(status in ('REVIEW','NEEDS_CHANGES','OPEN','RESERVED','REVEALED','SENT','RECEIVED','DISPUTED')),reason text,created timestamptz default now());
create table payout_accounts(req int primary key references fare_requests,cipher text not null);
create table reservations(id uuid primary key default gen_random_uuid(),req int references fare_requests, sponsor text references profiles, expires timestamptz, seen timestamptz,active boolean default true);
create unique index one_offer on reservations(req) where active;
create unique index one_sponsor on reservations(sponsor) where active;
create table consents(rid uuid primary key references reservations,created timestamptz default now());
create table disputes(rid uuid primary key references reservations,created timestamptz default now(), resolved text);
create table notifications(owner text primary key references profiles, message text);
create table evidence(obj uuid primary key,owner text references profiles,kind text,req int, digest text,created timestamptz default now(),blocked boolean default false);
create index evidence_lookup on evidence(owner,kind,req) where not blocked;
create index hashes on evidence(digest);
create table deletion_jobs(obj uuid primary key, due timestamptz default now(), failures int default 0);
create table audit_log(actor text,k uuid,action text,target text,created timestamptz default now(),primary key(actor,k));
create index activity on audit_log(actor,created);
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='fare' loop
 execute format('alter table fare.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema fare from public,anon,authenticated;

create function block_files(u text, typ text, n int) returns void language sql as $$
 with gone as (update evidence set blocked=true where owner=u and kind=typ and req is not distinct from n returning obj)
 insert into deletion_jobs select obj from gone on conflict(obj) do update set due=now()
$$;
create function notify_user(u text,msg text) returns void language sql as $$
 insert into notifications values(u,msg) on conflict(owner) do update set message=excluded.message
$$;

create function public.fare_api(who text,mail text,op text,b jsonb,extra boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
 e events; p profiles; f fare_requests; r reservations; v verifications; a attendance;
 n int:=(b->>'id')::int; u text; typ text:=b->>'kind'; objid uuid:=(b->>'obj')::uuid;
 ok boolean; admin_ok boolean; accepting boolean; matching boolean; result jsonb; item jsonb; cost bigint:=0;
 why text:=nullif(trim(left(b->>'reason',150)),''); newstate text; stamp timestamptz;
begin
 -- Single event. Serialize mutations, including expiry, before checking the clock.
 if op in ('summary','me','offers') then select * into e from events;
 else select * into e from events for update; end if;
 stamp:=clock_timestamp();
 accepting:=coalesce(e.intake and stamp between e.starts and e.closes,false);
 matching:=coalesce(e.booking and stamp between e.starts and e.deadline,false);
 result:=jsonb_build_object('registration',coalesce(e.intake and stamp<e.deadline and e.starts<e.closes and e.closes<=e.deadline and e.deadline<e.purge and e.cap is not null and e.notice is not null and e.venue is not null and e.contact is not null and e.policy is not null,false),'intake',accepting,'booking',matching,'sharing',e.sharing,'cap',e.cap,'starts',e.starts,'closes',e.closes,'deadline',e.deadline,'purge',e.purge,'venue',e.venue,'notice',e.notice,'contact',e.contact,'policy',e.policy,
 'total',(select coalesce(sum(amount),0) from fare_requests where status='RECEIVED'),
 'count',(select count(*) from fare_requests where status='RECEIVED'),
 'waiting',(select count(*) from fare_requests where status='OPEN'));
 if op='summary' then return result; end if;
 if op='retry' and who is null and extra then
  update deletion_jobs set due=stamp where failures>0;return '{}';
 end if;
 if op='expire' and extra and who is null then
  with ended as (update reservations set active=false where active and seen is null and expires<=stamp returning req)
  update fare_requests set status='OPEN' where status='RESERVED' and id in(select req from ended);
  return '{}';
 end if;
 if who is null and extra and op='clean' then
  if stamp>=e.purge then
   update events set intake=false,booking=false,sharing=false;
   delete from payout_accounts;
   update evidence set blocked=true;
   insert into deletion_jobs select obj from evidence on conflict do nothing;
   update verifications set details=null,member=null where details is not null;
   update fare_requests set legs=null where legs is not null;
   update profiles set member=null where member is not null;
  end if;
  return coalesce((select jsonb_agg(obj) from (select obj from deletion_jobs where due<=stamp order by due limit 25) j),'[]');
 elsif who is null and extra and op='deleted' then
  if (b->>'ok')::boolean then delete from deletion_jobs where obj=objid and due<=stamp; delete from evidence where obj=objid and blocked;
  else update deletion_jobs set failures=failures+1,due=stamp+interval '5 minutes' where obj=objid; end if;
  return '{}';
 end if;
 if who is null or mail is null or e.purge is null or stamp>=e.purge or e.cap is null or e.venue is null or e.notice is null or e.policy is null or e.contact is null or not coalesce(e.starts<e.closes and e.closes<=e.deadline and e.deadline<e.purge,false) then raise exception '403'; end if;
 if op='join' and e.intake and b->>'role' in ('student','alumni') and stamp<e.deadline then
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
   where q.owner=who or z.sponsor=who or (op='offers' and q.status='OPEN')),'[]'));
  if admin_ok then
   result:=result||jsonb_build_object('uploads',e.uploads,'budget',e.budget,'flags',jsonb_build_array(e.intake,e.booking,e.sharing),
   'jobs',(select count(*) from deletion_jobs),'failed',(select count(*) from deletion_jobs where failures>0),
   'queue',coalesce((select jsonb_agg(to_jsonb(t)-'owner'||jsonb_build_object('files',(select jsonb_agg(m.obj) from evidence m where m.owner=t.owner and m.kind=t.kind and m.req is not distinct from t.id and not m.blocked),
   'duplicate',exists(select from evidence m join evidence h on m.digest=h.digest and m.obj<>h.obj where m.owner=t.owner and not m.blocked)) order by t.created)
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
  if not e.intake or not ((accepting and p.role='student') or (p.role='alumni' and stamp<e.deadline) or (p.role='student' and stamp<e.starts)) then raise exception '403';end if;
  if e.uploads>=e.budget or (select count(*) from audit_log where actor=who and action='stage')>24 then raise exception '429';end if;
  update events set uploads=uploads+1;
  insert into evidence(obj,owner,digest,blocked) values(objid,who,b->>'digest',true);
  insert into deletion_jobs(obj,due) values(objid,stamp+interval '15 minutes');
  return '{}';
 end if;
 if op in ('verify','attendance','request') then
  if coalesce(jsonb_array_length(b->'files'),0) not between 1 and 3 or (op<>'request' and jsonb_array_length(b->'files')<>1) then raise exception '422';end if;
  n:=null;
  if op='verify' and e.intake and stamp<e.deadline and not ok and coalesce(v.status,'')<>'REVIEW' and (p.role='alumni' or b->>'member' is not null) then
   insert into verifications values(who,'REVIEW',b->'details',b->>'member',null,stamp)
   on conflict(owner) do update set status='REVIEW',details=excluded.details,member=excluded.member,reason=null,created=stamp;
  elsif op='attendance' and accepting and ok and p.role='student' and coalesce(a.status,'') in ('','NEEDS_CHANGES') then
   insert into attendance values(who,'REVIEW',null,stamp) on conflict(owner) do update set status='REVIEW',reason=null,created=stamp;
  elsif op='request' and accepting and ok and p.role='student' and a.status='APPROVED' and jsonb_array_length(b->'legs')=jsonb_array_length(b->'files') then
   for item in select * from jsonb_array_elements(b->'legs') loop
    if not coalesce(jsonb_typeof(item->'won')='number' and item->>'won' ~ '^[1-9][0-9]{0,7}$' and item->>'method' in ('기차','버스','지하철','택시') and length(trim(item->>'route')) between 2 and 80,false) then raise exception '422';end if;
    cost:=cost+(item->>'won')::int;
   end loop;
   insert into fare_requests(owner,direction,legs,amount,status) values(who,b->>'direction',b->'legs',least(cost,e.cap),'REVIEW')
    on conflict(owner,direction) do update set status='REVIEW',legs=excluded.legs,amount=excluded.amount,reason=null,created=stamp where fare_requests.status='NEEDS_CHANGES' returning id into n;
   if n is null then raise exception '409';end if;
   insert into payout_accounts values(n,b->>'cipher');
  else raise exception '409';end if;
  for objid in select value::uuid from jsonb_array_elements_text(b->'files') loop
   update evidence set kind=op,req=n,blocked=false where obj=objid and owner=who and kind is null and created>stamp-interval '12 minutes';
   if not found then raise exception '403';end if;
   delete from deletion_jobs where obj=objid;
  end loop;
  return '{}';
 end if;
 if op='review' and admin_ok then
  select uid into u from profiles where id=(b->>'ref')::uuid;
  newstate:=case when b->>'approve'='true' then 'APPROVED' else 'NEEDS_CHANGES' end;
  if newstate='NEEDS_CHANGES' and why is null then raise exception '422';end if;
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
 update fare_requests set status=newstate where id=n;
 if op='reveal' then return jsonb_build_object('cipher',(select cipher from payout_accounts where req=n));end if;
 return '{}';
end $$;
revoke all on function public.fare_api(text,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.fare_api(text,text,text,jsonb,boolean) to service_role;
reset search_path;
