-- Apply after 009 and the certificate review Edge update. No portal exception.
begin;
set local lock_timeout='5s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 worker text := pg_get_functiondef('public.fare_ocr(text,text,jsonb)'::regprocedure);
 old_check text := $a$if not exists(select from verifications where owner=u and member is not null and member=b->>'check_member') then raise exception '422';end if;$a$;
 new_check text := $a$if b->'number_absent'='true'::jsonb then
        -- Admin review only. The self-declared number still enforces uniqueness.
        if b->>'check_member' is not null or not exists(
          select from verifications pending where pending.owner=u and pending.status='REVIEW'
            and pending.created=(b->>'created')::timestamptz and pending.member is not null
            and length(trim(pending.details->>'name'))>0 and length(trim(pending.details->>'department'))>0
        ) then raise exception '422';end if;
        if not exists(select from scan_pending sp where sp.ref=(b->>'ref')::uuid
           and sp.kind='verify' and sp.created=(b->>'created')::timestamptz and cardinality(sp.ids)=1
           and not sp.duplicate and sp.details->>'role'='student' and sp.details->>'conflict'='false')
          then raise exception '409';end if;
        update audit_log set action=case when action='ocr_approve' then 'cert_ocr_no_id' else 'cert_review_no_id' end
          where actor=who and k=(b->>'key')::uuid;
      elsif not exists(select from verifications where owner=u and member is not null and member=b->>'check_member') then raise exception '422';end if;$a$;
 old_pass text := $a$'check_member',payload->>'check_member'$a$;
 new_pass text := $a$'check_member',payload->>'check_member','number_absent',payload->'number_absent'$a$;
begin
 perform 1 from fare.events where id=1 for update;
 if strpos(api,new_check)>0 and strpos(worker,new_pass)>0 then return;end if;
 if strpos(api,old_check)=0 or strpos(worker,old_pass)=0 or strpos(worker,new_pass)>0 then
   raise exception 'Expected alumni and worker migrations'; end if;
 execute replace(api,old_check,new_check);
 execute replace(worker,old_pass,new_pass);
 -- Re-evaluate pending student screenshots once under the certificate rules.
 -- This does not enable the scheduler or approve a row on its own.
 update fare.scan_work w set issue=null,lease=null,expires=null,tries=0
 from fare.scan_pending sp
 where w.obj=sp.obj and sp.kind='verify' and sp.details->>'role'='student'
   and sp.details->>'known'='true' and sp.details->>'conflict'='false'
   and not sp.duplicate and cardinality(sp.ids)=1;
end $upgrade$;
commit;
select 'CERTIFICATES_READY' result, enabled,
 (select count(*) from fare.scan_pending sp where sp.kind='verify' and sp.details->>'role'='student') pending_students
 from fare.scan_state where id=1;
