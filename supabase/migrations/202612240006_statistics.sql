-- Apply once after scoped writes. The operational start time is set separately.
begin;
set local search_path=pg_catalog,fare;
create table fare.final_report (
 id int primary key check(id=1), totals jsonb not null,
 frozen_at timestamptz not null, auth_users int check(auth_users>=0), auth_finished timestamptz
);
alter table fare.final_report enable row level security;
revoke all on fare.final_report from public,anon,authenticated,service_role;

create function fare.totals() returns jsonb language sql stable set search_path=pg_catalog,fare as $$
 with completed as (select id,owner,amount from fare_requests where status='RECEIVED'),
 members as (select p.uid,p.role,v.status from profiles p left join verifications v on v.owner=p.uid where p.role<>'admin')
 select jsonb_build_object(
 'members',(select count(*) from members),
 'students',(select count(*) from members where role='student' and status='APPROVED'),
 'alumni',(select count(*) from members where role='alumni' and status='APPROVED'),
 'applicants',(select count(distinct owner) from fare_requests),
 'recipients',(select count(distinct owner) from completed),
 'donors',(select count(distinct r.sponsor) from reservations r join completed q on q.id=r.req
   where r.seen is not null and not exists(select from disputes x where x.rid=r.id and x.resolved='unpaid')),
 'completed',(select count(*) from completed),
 'unmatched',(select count(*) from fare_requests where status='UNMATCHED'),
 'unconfirmed',(select count(*) from fare_requests where status in ('REVEALED','SENT','DISPUTED')),
 'won',(select coalesce(sum(amount),0) from completed),
 'average',(select coalesce(round(sum(amount)::numeric/nullif(count(distinct owner),0)),0) from completed))
$$;
revoke all on function fare.totals() from public,anon,authenticated,service_role;

-- Runs only inside the existing authenticated cleanup job, under the event row lock.
create function fare.freeze_report() returns void language plpgsql set search_path=pg_catalog,fare as $$
begin
 if not exists(select from events where id=1 and deadline is not null and
   clock_timestamp()>=deadline+interval '720 hours' and purge<=clock_timestamp())
   or exists(select from final_report where id=1) then return; end if;
 insert into final_report(id,totals,frozen_at) values(1,fare.totals(),clock_timestamp());
 -- Keep only opaque file IDs for unfinished R2 retries, with no membership link.
 update evidence set owner=null,req=null,digest=null,kind=null,blocked=true where obj is not null;
 delete from consents where rid is not null;
 delete from disputes where rid is not null;
 delete from reservations where id is not null;
 delete from fare_requests where id is not null;
 delete from notifications where owner is not null;
 delete from verifications where owner is not null;
 delete from attendance where owner is not null;
 delete from audit_log where actor is not null;
 delete from profiles where role in ('student','alumni');
end $$;
revoke all on function fare.freeze_report() from public,anon,authenticated,service_role;

-- Only the Edge service can call the guard. No applicant action maps to these operations.
create function fare.auth_cleanup(op text,b jsonb) returns jsonb language plpgsql set search_path=pg_catalog,fare as $$
declare keep jsonb;
begin
 if not exists(select from final_report where id=1 and auth_finished is null)
   or not exists(select from events where id=1 and deadline+interval '720 hours'<=clock_timestamp())
 then return '{}'::jsonb; end if;
 select jsonb_agg(uid) into keep from profiles where role='admin';
 if keep is null then raise exception 'No protected administrator'; end if;
 if op='authBegin' then
   update final_report set auth_users=coalesce(auth_users,(b->>'count')::int) where id=1;
 elsif op='authDone' then
   update final_report set auth_finished=clock_timestamp() where id=1 and auth_users is not null;
 end if;
 return jsonb_build_object('keep',keep);
end $$;
revoke all on function fare.auth_cleanup(text,jsonb) from public,anon,authenticated,service_role;

create function fare.receipt_ok(item jsonb) returns boolean language plpgsql stable set search_path=pg_catalog as $$
declare paid text:=item->>'paidAt'; method text:=item->>'method';
begin
 if paid is null or paid !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$'
   then return false; end if;
 if paid::timestamp > (clock_timestamp() at time zone 'Asia/Seoul') then return false; end if;
 if method in ('택시','시내버스','지하철') then
   return left(paid,10) between '2026-12-26' and '2026-12-28';
 end if;
 return coalesce(method in ('기차','고속버스','비행기') and paid>='2026-12-23T20:00',false);
exception when datetime_field_overflow or invalid_datetime_format then return false;
end $$;
revoke all on function fare.receipt_ok(jsonb) from public,anon,authenticated,service_role;

do $upgrade$
declare
 def text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if to_regclass('fare.upload_trial') is not null then raise exception 'Restore the registration API first'; end if;
 for original,replacement in values
 ($a$if why='AUTO_OCR_V1' and newstate='APPROVED' then$a$,$a$if why='AUTO_OCR_V1' then raise exception '409';end if;
 if why='AUTO_OCR_V2' and newstate='APPROVED' then$a$),
 ($a$'screenVersion',1$a$,$a$'screenVersion',2$a$),
 ($a$item->>'method' in ('기차','버스','지하철','택시')$a$,$a$fare.receipt_ok(item)$a$),
 ($a$if op='summary' then return result; end if;$a$,$a$
 if op in ('authPlan','authBegin','authDone') and who is null and extra then return fare.auth_cleanup(op,b); end if;
 if exists(select from final_report where id=1) then
   result:=result||(select jsonb_build_object('count',totals->'completed','total',totals->'won') from final_report where id=1);
 end if;
 if op='summary' then return result; end if;
 if op='me' and extra and exists(select from profiles where uid=who and email_key=mail and role='admin') then
   result:=result||jsonb_build_object('stats',coalesce((select totals from final_report where id=1),fare.totals()),
    'frozenAt',(select frozen_at from final_report where id=1),
    'authUsers',(select auth_users from final_report where id=1),
    'authFinished',(select auth_finished from final_report where id=1));
   if stamp>=e.purge then
     return result||jsonb_build_object('role','admin','queue','[]'::jsonb,'rows','[]'::jsonb,
      'flags','[false,false,false]'::jsonb,'uploads',e.uploads,'budget',e.budget,
      'jobs',(select count(*) from deletion_jobs),'failed',(select count(*) from deletion_jobs where failures>0));
   end if;
 end if;
 $a$),
 ($a$update profiles set member=null where member is not null;$a$,$a$update profiles set member=null where member is not null;
   perform fare.freeze_report();$a$)
 loop
   if strpos(def,original)=0 then raise exception 'Unexpected fare_api version'; end if;
   def:=replace(def,original,replacement);
 end loop;
 execute def;
end $upgrade$;
commit;
