-- Only future, explicitly opted-in account versions. Never copy donor payout data.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
create table if not exists fare.dispute_accounts(
 req int primary key references fare.fare_requests(id) on delete cascade,
 cipher text not null check (length(cipher)>0),
 consent_key uuid not null,
 version text not null check (version='dispute-account-v1'),
 consent_at timestamptz not null,
 expires timestamptz not null check (expires>consent_at)
);
alter table fare.dispute_accounts enable row level security;
revoke all on fare.dispute_accounts from public,anon,authenticated,service_role;

create or replace function fare.save_dispute_account(request_id int, payload jsonb, at_time timestamptz, cutoff timestamptz)
returns void language plpgsql set search_path=pg_catalog as $fn$
begin
 delete from fare.dispute_accounts where req=request_id;
 if payload->>'disputeConsent'='dispute-account-v1' then
   if nullif(trim(payload->>'disputeCipher'),'') is null or cutoff is null or cutoff<=at_time then
     raise exception '422';
   end if;
   insert into fare.dispute_accounts(req,cipher,consent_key,version,consent_at,expires)
    values(request_id,payload->>'disputeCipher',(payload->>'key')::uuid,payload->>'disputeConsent',at_time,cutoff);
 end if;
end $fn$;
revoke all on function fare.save_dispute_account(int,jsonb,timestamptz,timestamptz) from public,anon,authenticated,service_role;

create or replace function fare.clear_dispute_account() returns trigger
language plpgsql set search_path=pg_catalog as $fn$
begin
 if new.status in ('CANCELLED','NEEDS_CHANGES','UNMATCHED')
    or (old.status='DISPUTED' and new.status<>'DISPUTED') then
   delete from fare.dispute_accounts where req=new.id;
 end if;
 return new;
end $fn$;
revoke all on function fare.clear_dispute_account() from public,anon,authenticated,service_role;
create or replace trigger clear_dispute_account after update of status on fare.fare_requests
 for each row execute function fare.clear_dispute_account();

do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text;
 replacement text;
 save_copy text:=$q$
   perform fare.save_dispute_account(n,b,stamp,least(e.purge,coalesce(e.deadline,stamp)+interval '168 hours'));$q$;
begin
 if strpos(api,'disputeAccountVersion')>0 then return; end if;
 if strpos(api,'disputeContacts')=0 then raise exception 'Expected migration 033';end if;
 for original,replacement in values
 ($q$'accountCorrectionVersion',1$q$,$q$'disputeAccountVersion',1,'accountCorrectionVersion',1$q$),
 ($q$insert into payout_accounts values(n,b->>'cipher');$q$,
  $q$insert into payout_accounts values(n,b->>'cipher');$q$||save_copy),
 ($q$update fare_requests set account_version=account_version+1 where id=n;$q$,
  $q$update fare_requests set account_version=account_version+1 where id=n;$q$||save_copy),
 ($q$if who is null and extra and op='clean' then$q$,
  $q$if who is null and extra and op='clean' then
   delete from fare.dispute_accounts where stamp>=least(expires,e.purge,e.deadline+interval '168 hours');$q$),
 ($q$'reportedAt',d.created,$q$,
  $q$'reportedAt',d.created,
         'accountAvailable',e.sharing and z.seen is not null and (z.active or z.sent_at is not null)
           and exists(select from fare.dispute_accounts da where da.req=x.id
             and stamp<least(da.expires,e.purge,e.deadline+interval '168 hours')),$q$),
 ($q$if op in ('requestAccountFix','changeAccount') then$q$,
  $q$if op='disputeAccount' then
   -- The shared audit_log insert above records actor, time and reservation UUID atomically.
   if admin_ok is not true or e.sharing is not true then raise exception '403';end if;
   if f.status is distinct from 'DISPUTED' then raise exception '409';end if;
   select jsonb_build_object('cipher',da.cipher,'consentKey',da.consent_key)
    into item from fare.dispute_accounts da
    join fare.reservations rr on rr.req=da.req
    join fare.disputes dd on dd.rid=rr.id
    where da.req=n and rr.id=(b->>'rid')::uuid and dd.resolved is null
      and rr.seen is not null and (rr.active or rr.sent_at is not null)
      and stamp<least(da.expires,e.purge,e.deadline+interval '168 hours');
   if not found then raise exception '409';end if;
   return item;
 end if;
 if op in ('requestAccountFix','changeAccount') then$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API at %',original; end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
