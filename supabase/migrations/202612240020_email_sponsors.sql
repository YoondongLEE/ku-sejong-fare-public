-- Apply after 019. Email is verified by the Edge handler before role registration.
begin;
set local lock_timeout='4s';
set local search_path=pg_catalog,fare;
select id from fare.events where id=1 for update;

-- Consent belongs to this exact submission, even if a returned request reused its ID.
create or replace function fare.sponsor_visible(q fare.fare_requests, previously_verified boolean)
returns boolean language sql stable set search_path=pg_catalog,fare as $$
 select exists(select from refund_acceptances h where h.req=q.id and h.actor=q.owner
   and h.rid is null and h.accepted_at=q.created and h.amount=q.amount and h.version='refund-v1'
   and (h.publication='direct-v2' or (previously_verified and h.publication='direct-v1')))
$$;
revoke all on function fare.sponsor_visible(fare.fare_requests,boolean) from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 guard_def text := pg_get_functiondef('public.fare_guard(text,text,text,jsonb,boolean)'::regprocedure);
 stats text := pg_get_functiondef('fare.totals()'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'fare.sponsor_visible')>0 then return; end if;
 if strpos(api,'''travel_date''')=0 then raise exception 'Apply migration 019 first'; end if;
 for original,replacement in values
 ($q$ok:=coalesce(v.status='APPROVED',false);$q$,
  $q$ok:=p.role='alumni' or (p.role='student' and coalesce(v.status='APPROVED',false));
 if p.role='alumni' and op in ('stage','verify') then raise exception '403'; end if;$q$),
 ($q$'verification',v.status,'reason',v.reason$q$,
  $q$'verification',case when p.role='alumni' then 'NOT_REQUIRED' else v.status end,'reason',case when p.role='student' then v.reason end$q$),
 ($q$'alumni',count(*) filter (where profile.role='alumni')$q$,
  $q$'alumni',(select count(*) from fare.profiles where role='alumni')$q$),
 ($q$(b->>'publication') is distinct from 'direct-v1'$q$,
  $q$(b->>'publication') is distinct from 'direct-v2'$q$),
 ($q$op='offers' and not ended and q.status='OPEN' and not q.reported$q$,
  $q$op='offers' and matching and q.status='OPEN' and not q.reported
       and fare.sponsor_visible(q,v.status='APPROVED')$q$),
 ($q$and m.slot=(b->>'slot')::int$q$,
  $q$and fare.sponsor_visible(q,v.status='APPROVED') and m.slot=(b->>'slot')::int$q$),
 ($q$if op='reserve' and matching and p.role='alumni' and ok and f.status='OPEN' then$q$,
  $q$if op='reserve' and matching and p.role='alumni' and ok and f.status='OPEN' then
  if not fare.sponsor_visible(f,v.status='APPROVED') then raise exception '403'; end if;$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,50);end if;
   api:=replace(api,original,replacement);
 end loop;
 if strpos(guard_def,$q$and role in ('student','alumni')$q$)=0 or
    strpos(stats,$q$role='alumni' and status='APPROVED'$q$)=0 then raise exception 'Unexpected guard or totals';end if;
 execute replace(guard_def,$q$and role in ('student','alumni')$q$,$q$and role='student'$q$);
 execute replace(stats,$q$role='alumni' and status='APPROVED'$q$,$q$role='alumni'$q$);
 execute api;
end $upgrade$;

-- Retire obsolete reviews through the existing evidence cleanup queue.
-- Preserve historical approvals for the narrower direct-v1 audience.
do $retire$
declare u text;
begin
 for u in update fare.verifications v set status='NOT_REQUIRED',reason=null,details=null,member=null
    from fare.profiles p where p.uid=v.owner and p.role='alumni'
    and v.status in ('REVIEW','NEEDS_CHANGES') returning v.owner
 loop
   perform fare.block_files(u,'verify',null);
   update fare.notifications set message='졸업생 가입이 완료되었습니다. 후원 메뉴를 이용할 수 있습니다.'
    where owner=u and message='보완 요청이 있습니다.';
 end loop;
end $retire$;
commit;
select 'EMAIL_SPONSORS_READY' as result;
