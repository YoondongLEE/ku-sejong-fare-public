-- A replacement gets a new ID so a stale offer cannot reserve the next submission.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 stats text := pg_get_functiondef('fare.totals()'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'''cancelVersion''')>0 then return; end if;
 if strpos(api,'''matched-account-v1''')=0 then raise exception 'Apply migration 024 first'; end if;
 for original,replacement in values
 ($q$'direction',q.direction,'amount',q.amount,'status',q.status,$q$,
  $q$'direction',q.direction,'amount',q.amount,'status',q.status,
     'cancelVersion',case when q.owner=who and p.role='student' and ok and not ended
       and q.status='OPEN' and not q.reported and z.id is null then q.created end,$q$),
 ($q$where q.owner=who or z.sponsor=who$q$,
  $q$where (q.owner=who and q.status<>'CANCELLED') or z.sponsor=who$q$),
 ($q$q.status<>'NEEDS_CHANGES'$q$,$q$q.status not in ('NEEDS_CHANGES','CANCELLED')$q$),
 ($q$on conflict(owner,direction) do update$q$,
  $q$on conflict(owner,direction) where status<>'CANCELLED' do update$q$),
 -- fare_api holds both the event and the request lock before this point.
 ($q$if op='report' then$q$,
  $q$if op='cancel' and typ='request' then
   if p.role is distinct from 'student' or not ok or f.owner<>who then raise exception '403'; end if;
   if ended or f.status<>'OPEN' or f.reported or b->>'rid' is not null
     or f.created is null or b->'created' is distinct from to_jsonb(f.created)
     or exists(select from reservations where req=n and active)
     then raise exception '409'; end if;
   perform block_files(who,'request',n);
   delete from payout_accounts where req=n;
   update fare_requests set status='CANCELLED',legs=null,posting=null,thanks=null,reason=null where id=n;
   return '{"cancelled":true}';
 end if;
 if op='report' then$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,50); end if;
   api:=replace(api,original,replacement);
 end loop;
 original:='count(distinct owner) from fare_requests)';
 if strpos(stats,original)=0 then raise exception 'Unexpected applicant stats'; end if;
 stats:=replace(stats,original,$q$count(distinct owner) from fare_requests where status<>'CANCELLED')$q$);

 alter table fare.fare_requests drop constraint fare_requests_status_check,
   add constraint fare_requests_status_check check(status in
    ('REVIEW','NEEDS_CHANGES','OPEN','RESERVED','REVEALED','SENT','RECEIVED','DISPUTED','UNMATCHED','CANCELLED')),
   drop constraint fare_requests_owner_direction_key;
 create unique index one_current_direction on fare.fare_requests(owner,direction) where status<>'CANCELLED';
 execute api;
 execute stats;
end $upgrade$;
commit;
select 'REQUEST_CANCELLATION_READY' as result;
