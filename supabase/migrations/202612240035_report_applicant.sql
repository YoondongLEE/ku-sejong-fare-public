-- Report details are derived from the current application, never copied into a report.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;

create or replace function fare.report_applicant(application fare.fare_requests)
returns jsonb language sql stable set search_path=pg_catalog as $fn$
 select jsonb_build_object(
   'submittedAt',application.created,'post',application.posting,
   'contactRef',jsonb_build_object('uid',student.uid,'key',student.email_key),
   'consents',(
     select jsonb_build_object('terms',terms.version,'publication',terms.publication,
                               'account',terms.account_consent)
     from fare.refund_acceptances terms where terms.req=application.id and terms.actor=application.owner
       and terms.rid is null and terms.accepted_at=application.created and terms.amount=application.amount
     limit 1),
   'proofSlots',(
     select jsonb_object_agg(proof.obj::text,proof.slot)
     from fare.evidence proof where proof.req=application.id and proof.owner=application.owner
       and proof.kind='request' and not proof.blocked and proof.slot is not null))
 from fare.profiles student where student.uid=application.owner and student.role='student'
$fn$;
revoke all on function fare.report_applicant(fare.fare_requests) from public,anon,authenticated,service_role;

-- Existing v1 consents cover bank and number only. Do not upgrade existing copies.
alter table fare.dispute_accounts drop constraint if exists dispute_accounts_version_check;
alter table fare.dispute_accounts add constraint dispute_accounts_version_check
 check (version in ('dispute-account-v1','dispute-account-v2'));
create or replace function fare.save_dispute_account(request_id int, payload jsonb, at_time timestamptz, cutoff timestamptz)
returns void language plpgsql set search_path=pg_catalog as $fn$
begin
 delete from fare.dispute_accounts where req=request_id;
 if payload->>'disputeConsent' in ('dispute-account-v1','dispute-account-v2') then
   if nullif(trim(payload->>'disputeCipher'),'') is null or cutoff is null or cutoff<=at_time then
     raise exception '422';
   end if;
   insert into fare.dispute_accounts(req,cipher,consent_key,version,consent_at,expires)
    values(request_id,payload->>'disputeCipher',(payload->>'key')::uuid,payload->>'disputeConsent',at_time,cutoff);
 end if;
end $fn$;
revoke all on function fare.save_dispute_account(int,jsonb,timestamptz,timestamptz) from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text;
 replacement text;
begin
 if strpos(api,'reportApplicantVersion')>0 then return; end if;
 if strpos(api,'disputeAccountVersion')=0 then raise exception 'Expected migration 034';end if;
 for original,replacement in values
 ($q$'cipher',da.cipher,'consentKey',da.consent_key$q$,
  $q$'cipher',da.cipher,'consentKey',da.consent_key,'version',da.version$q$),
 ($q$'disputeAccountVersion',1$q$,$q$'reportApplicantVersion',1,'disputeAccountVersion',1$q$),
 ($q$'reportId',h.id,'id',h.req,$q$,
  $q$'reportId',h.id,'id',h.req,
       'applicant',case when op='me' and b->'reportApplicants'='true'::jsonb and q.reported
            and h.resolution is null then fare.report_applicant(q) end,$q$),
 ($q$'reportedAt',d.created,$q$,
  $q$'reportedAt',d.created,
         'applicant',case when b->'reportApplicants'='true'::jsonb then fare.report_applicant(x) end,$q$),
 ($q$jsonb_agg(m.obj) from evidence m where m.req=h.req$q$,
  $q$jsonb_agg(m.obj order by m.slot,m.obj) from evidence m where m.req=h.req$q$),
 ($q$jsonb_agg(m.obj) from evidence m where m.owner=t.owner$q$,
  $q$jsonb_agg(m.obj order by m.slot,m.obj) from evidence m where m.owner=t.owner$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API at %',original; end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
