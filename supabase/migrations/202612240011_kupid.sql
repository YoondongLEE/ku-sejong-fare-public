-- Require the new undergraduate KUPID proof and ID match for student approvals.
-- No existing approvals are modified. Never retain OCR text or the printed ID.
begin;
set local lock_timeout='5s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 worker text := pg_get_functiondef('public.fare_ocr(text,text,jsonb)'::regprocedure);
 old_check text := $a$if b->'number_absent'='true'::jsonb then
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
 new_check text := $a$if b->'kupid_reviewed' is distinct from 'true'::jsonb or b ? 'number_absent'
         or not exists(select from scan_pending sp where sp.ref=(b->>'ref')::uuid
           and sp.kind='verify' and sp.created=(b->>'created')::timestamptz and cardinality(sp.ids)=1
           and not sp.duplicate and sp.details->>'role'='student' and sp.details->>'conflict'='false'
           and sp.details->>'proof'='kupid'
           and not exists(select from scan_work sw where sw.obj=sp.obj
             and (sw.issue like '대학원 과정%' or sw.issue like '주민등록번호 항목%'))) then raise exception '409';end if;
      if not exists(select from verifications pending where pending.owner=u and pending.status='REVIEW'
           and pending.created=(b->>'created')::timestamptz and pending.member is not null
           and (pending.member=b->>'check_member' or (
             b->>'check_member' is null and pending.details->'idMatched'='true'::jsonb
             and not exists(select from audit_log where actor=who and k=(b->>'key')::uuid and action='ocr_approve')
           ))) then raise exception '422';end if;$a$;
 old_submit text := $a$insert into verifications values(who,'REVIEW',b->'details',b->>'member',null,stamp)$a$;
 new_submit text := $a$if p.role='student' and (b->'details'->>'proof' is distinct from 'kupid' or
          nullif(b->>'member','') is null) then raise exception '422';end if;
   insert into verifications values(who,'REVIEW',(b->'details')-'idMatched',b->>'member',null,stamp)$a$;
 old_pass text := $a$'number_absent',payload->'number_absent'$a$;
 new_pass text := $a$'kupid_reviewed',payload->'kupid'$a$;
 finish text := $a$if reason is null and (payload->'matched')='true'::jsonb then$a$;
 compare_id text := $a$if q.kind='verify' and q.details->>'role'='student' and not q.duplicate
     and q.details->>'conflict'='false' and q.details->>'proof'='kupid'
     and payload->'kupid'='true'::jsonb and payload->>'check_member' is not null
     and reason is not null and payload->>'failed' is distinct from 'true' then
   update verifications set details=details||jsonb_build_object('idMatched',member=payload->>'check_member')
     where owner=(select uid from profiles where id=q.ref) and status='REVIEW' and created=q.created;
 end if;
 $a$;
begin
 perform 1 from fare.events where id=1 for update;
 if strpos(api,new_check)>0 and strpos(api,new_submit)>0 and strpos(worker,new_pass)>0 and strpos(worker,compare_id)>0 then return;end if;
 if strpos(api,old_check)=0 or strpos(api,old_submit)=0 or strpos(worker,old_pass)=0 or strpos(worker,finish)=0 then
   raise exception 'Expected 010 certificate review and OCR functions';
 end if;
 execute replace(replace(api,old_check,new_check),old_submit,new_submit);
 execute replace(replace(worker,old_pass,new_pass),finish,compare_id||finish);
end $upgrade$;
commit;
select 'KUPID_READY' result, enabled from fare.scan_state where id=1;
