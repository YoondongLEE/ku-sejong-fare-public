-- Both request and changeAccount call this inside the same transaction as the payout write.
-- Previously stored copies keep their original consent scope and expiry.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
do $check$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
begin
 if strpos(api,'reportApplicantVersion')=0 or
    array_length(string_to_array(api,'perform fare.save_dispute_account(n,b,stamp,'),1) is distinct from 3 then
   raise exception 'Expected both account write paths from 035';
 end if;
end $check$;

create or replace function fare.save_dispute_account(request_id int, payload jsonb, at_time timestamptz, cutoff timestamptz)
returns void language plpgsql set search_path=pg_catalog as $fn$
begin
 if payload->'disputeConsent' is distinct from '"dispute-account-v2"'::jsonb
    or jsonb_typeof(payload->'disputeCipher') is distinct from 'string'
    or nullif(trim(payload->>'disputeCipher'),'') is null
    or cutoff is null or cutoff<=at_time then
   raise exception '422';
 end if;
 insert into fare.dispute_accounts(req,cipher,consent_key,version,consent_at,expires)
 values(request_id,payload->>'disputeCipher',(payload->>'key')::uuid,payload->>'disputeConsent',at_time,cutoff)
 on conflict (req) do update set cipher=excluded.cipher,consent_key=excluded.consent_key,
   version=excluded.version,consent_at=excluded.consent_at,expires=excluded.expires;
end $fn$;
revoke all on function fare.save_dispute_account(int,jsonb,timestamptz,timestamptz) from public,anon,authenticated,service_role;
commit;
