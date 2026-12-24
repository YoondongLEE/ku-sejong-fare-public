-- Only verified database roles decide which evidence requires a student number.
begin;
set local lock_timeout='3s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 worker text := pg_get_functiondef('public.fare_ocr(text,text,jsonb)'::regprocedure);
 old_check text := $a$if newstate='APPROVED' and exists(select from verifications where owner=u and member is not null and member is distinct from (b->>'check_member')) then raise exception '422';end if;
   if newstate='APPROVED' then update profiles set member=(select member from verifications where owner=u) where uid=u;end if;$a$;
 new_check text := $a$if newstate='APPROVED' then
    if exists(select from profiles where uid=u and role='alumni') then
      -- Never promote a legacy, unverified number into a unique profile ID.
      if b->>'check_member' is not null then raise exception '422';end if;
    elsif exists(select from profiles where uid=u and role='student') then
      if not exists(select from verifications where owner=u and member is not null and member=b->>'check_member') then raise exception '422';end if;
      update profiles set member=(select member from verifications where owner=u) where uid=u;
    else raise exception '403'; end if;
   end if;$a$;
 old_skip text := $a$elsif q.kind='verify' and not (q.details->>'known')::boolean then$a$;
 new_skip text := $a$elsif q.kind='verify' and (q.details->>'role') is distinct from 'alumni' and not (q.details->>'known')::boolean then$a$;
begin
 if strpos(api,old_check)>0 then execute replace(api,old_check,new_check);
 elsif strpos(api,new_check)=0 then raise exception 'Unexpected review API';end if;
 if strpos(worker,old_skip)>0 then execute replace(worker,old_skip,new_skip);
 elsif strpos(worker,new_skip)=0 then raise exception 'Unexpected worker API';end if;
end $upgrade$;
commit;
select 'ALUMNI_REVIEW_READY' as result, enabled from fare.scan_state where id=1;
