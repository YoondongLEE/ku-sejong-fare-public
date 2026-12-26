-- Distinguish a submitted number mismatch from a review state conflict.
-- Keep the original fare_guard revalidation and never store OCR text or digits.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 worker text := pg_get_functiondef('public.fare_ocr(text,text,jsonb)'::regprocedure);
 anchor text := $a$if reason is null and (payload->'matched')='true'::jsonb then$a$;
 before_approval text := $a$if reason is null and payload->>'matched'='true' and q.kind='verify'
    and q.details->>'role'='student' then
   if q.details->>'proof' is distinct from 'kupid' or payload->>'kupid' is distinct from 'true'
      or nullif(payload->>'check_member','') is null then
     reason:='KUPID 학번 판독 확인 필요';
   elsif exists(select from verifications v join profiles p on v.owner=p.uid
      where p.id=q.ref and v.created=q.created and v.status='REVIEW' and v.member is not null
        and v.member<>payload->>'check_member') then
     reason:='입력한 학번과 증빙에서 읽은 학번이 다릅니다';
     update verifications set details=details||'{"idMatched":false}'::jsonb
       where owner=(select uid from profiles where id=q.ref) and status='REVIEW' and created=q.created;
   end if;
 end if;
 $a$;
 old_error text := $a$reason:='학번 또는 신청 상태 확인 필요';$a$;
 new_error text := $a$reason:=case when sqlerrm='409' then '신청 상태 또는 중복 여부 확인 필요'
       else '승인 조건 확인 필요' end;$a$;
begin
 if strpos(worker,before_approval)>0 and strpos(worker,new_error)>0 then return;end if;
 if strpos(worker,anchor)=0 or strpos(worker,old_error)=0 or strpos(worker,'idMatched')=0 then
    raise exception 'Unexpected OCR function';
 end if;
 execute replace(replace(worker,anchor,before_approval||anchor),old_error,new_error);
end $upgrade$;
commit;
select 'STUDENT_MATCH_READY' as result;
