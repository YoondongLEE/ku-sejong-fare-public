-- Manual KUPID approvals reference the viewed file. OCR still supplies a matching ID.
-- No pending submission is processed here. Keep the applicant's duplicate key.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 old_file text := $a$if op='file' and admin_ok and exists(select from evidence where obj=objid and not blocked) then return to_jsonb(objid); end if;$a$;
 new_file text := $a$if op='file' and admin_ok and exists(select from evidence where obj=objid and not blocked) then
   update audit_log set target=objid::text where actor=who and k=(b->>'key')::uuid and action='file'
     and exists(select from evidence where obj=objid and kind='verify');
   return to_jsonb(objid);
 end if;$a$;
 old_review text := $a$if not exists(select from verifications pending where pending.owner=u and pending.status='REVIEW'
           and pending.created=(b->>'created')::timestamptz and pending.member is not null
           and (pending.member=b->>'check_member' or ($a$;
 new_review text := $a$if objid is not null then
        if coalesce(b->>'reason','')<>'' or b->>'check_member' is not null or not exists(
          select from scan_pending sp join audit_log opened on opened.actor=who
            and opened.action='file' and opened.target=sp.obj::text and opened.created>=sp.created
          where sp.ref=(b->>'ref')::uuid and sp.kind='verify' and sp.obj=objid
            and sp.created=(b->>'created')::timestamptz and sp.details->>'known'='true'
        ) then raise exception '409';end if;
        update audit_log set action='manual_kupid' where actor=who and k=(b->>'key')::uuid and action='review';
        if not found then raise exception '403';end if;
      elsif not exists(select from verifications pending where pending.owner=u and pending.status='REVIEW'
           and pending.created=(b->>'created')::timestamptz and pending.member is not null
           and (pending.member=b->>'check_member' or ($a$;
begin
 if strpos(api,new_review)>0 and strpos(api,new_file)>0 then return;end if;
 if strpos(api,old_file)=0 or strpos(api,old_review)=0
   or strpos(api,$a$and not sp.duplicate and sp.details->>'role' in ('student','alumni') and sp.details->>'conflict'='false'$a$)=0
   or strpos(api,$a$if b->'kupid_reviewed' is distinct from 'true'::jsonb$a$)=0 then
   raise exception 'Unexpected KUPID review function';
 end if;
 execute replace(replace(api,old_file,new_file),old_review,new_review);
end $upgrade$;
commit;
select 'MANUAL_KUPID_READY' as result;
