-- Works with or without taxi split (037). Does not process pending applications.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'manual_kupid_duplicate')>0 then return; end if;
 if strpos(api,$q$and opened.action='file' and opened.target=sp.obj::text and opened.created>=sp.created$q$)=0
    or strpos(api,$q$and sp.details->>'conflict'='false'$q$)=0
    or strpos(api,$q$if op='review' and admin_ok then$q$)=0 then
   raise exception 'Expected manual review safeguards from 016';
 end if;
 for original,replacement in values
 ($q$'queue',coalesce((select jsonb_agg(to_jsonb(t)$q$,
  $q$'manualDuplicateVersion',1,'queue',coalesce((select jsonb_agg(to_jsonb(t)$q$),
 ($q$and not sp.duplicate and sp.details->>'role' in ('student','alumni')$q$,
  $q$and (case when sp.duplicate then
              sp.details->>'role'='student' and sp.obj=objid
              and b->>'reason'='MANUAL_DUPLICATE_V1'
              and exists(select from evidence proof join seen_images prev
                 on prev.digest=proof.digest and prev.obj<>proof.obj where proof.obj=sp.obj)
            else coalesce(b->>'reason','')<>'MANUAL_DUPLICATE_V1' end)
           and sp.details->>'role' in ('student','alumni')$q$),
 ($q$if coalesce(b->>'reason','')<>'' or b->>'check_member' is not null or not exists($q$,
  $q$if coalesce(b->>'reason','') not in ('','MANUAL_DUPLICATE_V1') or b->>'check_member' is not null or not exists($q$),
 ($q$update audit_log set action='manual_kupid' where actor=who and k=(b->>'key')::uuid and action='review';$q$,
  $q$update audit_log set action=case when why='MANUAL_DUPLICATE_V1' then 'manual_kupid_duplicate' else 'manual_kupid' end
         where actor=who and k=(b->>'key')::uuid and action='review';$q$),
 ($q$if not found then raise exception '403';end if;
      elsif not exists(select from verifications pending$q$,
  $q$if not found then raise exception '403';end if;
        why:=null;
      elsif not exists(select from verifications pending$q$)
 loop
   if array_length(string_to_array(api,original),1) is distinct from 2 then
     raise exception 'Unexpected manual review API near %',left(original,50);
   end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'MANUAL_DUPLICATE_READY' as result;
