-- KUPID alumni use the same ID checks as students, without changing roles.
-- Graduation certificates retain the separate, number-free approval path.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 worker text := pg_get_functiondef('public.fare_ocr(text,text,jsonb)'::regprocedure);
 submit text := $a$if p.role='student' and (b->'details'->>'proof' is distinct from 'kupid'$a$;
 new_submit text := $a$if p.role='alumni' and b->'details'->>'proof' is distinct from 'kupid'
        and (b->>'member' is not null or b->'details' ? 'proof') then raise exception '422';end if;
   if (p.role='student' or b->'details'->>'proof'='kupid') and (b->'details'->>'proof' is distinct from 'kupid'$a$;
 approval text := $a$if exists(select from profiles where uid=u and role='alumni') then
      -- Never promote a legacy, unverified number into a unique profile ID.
      if b->>'check_member' is not null then raise exception '422';end if;
    elsif exists(select from profiles where uid=u and role='student') then$a$;
 new_approval text := $a$if exists(select from profiles h join verifications pending on pending.owner=h.uid
       where h.uid=u and h.role='alumni' and pending.status='REVIEW'
         and pending.created=(b->>'created')::timestamptz
         and pending.details->>'proof' is distinct from 'kupid') then
      if b->>'check_member' is not null or b->>'kupid_reviewed'='true' then raise exception '422';end if;
    elsif exists(select from profiles where uid=u and role in ('student','alumni')) then$a$;
 check_role text := $a$sp.details->>'role'='student' and sp.details->>'conflict'='false'$a$;
 check_kupid text := $a$sp.details->>'role' in ('student','alumni') and sp.details->>'conflict'='false'$a$;
 id_guard text := $a$q.details->>'role'='student'$a$;
 role_guard text := $a$(q.details->>'role'='student' or (q.details->>'role'='alumni' and q.details->>'proof'='kupid'))$a$;
begin
 if strpos(api,new_submit)>0 and strpos(api,new_approval)>0 and strpos(worker,role_guard)>0 then return;end if;
 if strpos(api,submit)=0 or strpos(api,approval)=0 or strpos(api,check_role)=0
    or strpos(api,$a$sp.details->>'proof'='kupid'$a$)=0
    or array_length(string_to_array(worker,id_guard),1)<>3 then
   raise exception 'Unexpected KUPID review functions';
 end if;
 execute replace(replace(replace(api,submit,new_submit),approval,new_approval),check_role,check_kupid);
 execute replace(worker,id_guard,role_guard);
end $upgrade$;
commit;
select 'ALUMNI_KUPID_READY' as result;
