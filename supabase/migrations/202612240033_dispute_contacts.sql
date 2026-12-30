-- Reuse the dispute's reservation and audit trail. Never copy an email to SQL.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 anchor text := $q$'rid',z.id,'sent',z.sent_at is not null) from fare_requests x$q$;
 replacement text := $q$'rid',z.id,'sent',z.sent_at is not null)
     || case when admin_ok and op='me' and b->'disputeContacts'='true'::jsonb
           and x.status='DISPUTED' then coalesce((
       select jsonb_build_object('dispute',jsonb_build_object(
         'reportedAt',d.created,
         'reportedBy',case reporter.actor when x.owner then 'student' when z.sponsor then 'alumni'
                       else case when reporter.actor is not null then 'admin' end end,
         'sentAt',coalesce(z.sent_at,(select min(log.created) from audit_log log
           where log.action='sent' and log.target=z.id::text and log.actor=z.sponsor)),
         'identity',case when z.sponsor_consent_at is not null and z.sponsor_consent_version='sponsor-v1'
                         then z.sponsor_identity end,
         'saved',z.sponsor_saved_at is not null,
         'contactRef',jsonb_build_object('uid',donor.uid,'key',donor.email_key)))
       from disputes d join profiles donor on donor.uid=z.sponsor and donor.role='alumni'
       left join lateral (select log.actor from audit_log log
         where log.action='dispute' and log.target=d.rid::text order by log.created limit 1) reporter on true
       where d.rid=z.id and d.resolved is null
     ),'{}'::jsonb) else '{}'::jsonb end from fare_requests x$q$;
begin
 if strpos(api,'disputeContacts')>0 then return; end if;
 if strpos(api,anchor)=0 or strpos(api,'sponsor_consent_version')=0 then
   raise exception 'Unexpected fare dispute API';
 end if;
 execute replace(api,anchor,replacement);
end $upgrade$;
commit;
