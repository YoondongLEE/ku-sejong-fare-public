-- Give an eligible donor a reason for a stale link without exposing the
-- reservation, sponsor, evidence or details of any other donor's application.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 anchor text := $q$if op='offers' and not(p.role='alumni' and ok) then raise exception '403';end if;$q$;
 availability text := $q$
  if op='offers' and matching and n is not null then
    result:=result||jsonb_build_object('offerAvailability',jsonb_build_object(
      'id',n,'state',coalesce((
        select case
          when q.status='RECEIVED' then 'COMPLETED'
          when q.status in ('RESERVED','REVEALED','SENT') and exists(
            select from reservations z where z.req=q.id and z.active and z.sponsor<>who
          ) then 'IN_PROGRESS'
          when q.status='OPEN' then 'OPEN'
        end
        from fare_requests q where q.id=n and not q.reported
          and fare.sponsor_visible(q,v.status='APPROVED')
      ),'UNAVAILABLE')));
  end if;$q$;
begin
 if strpos(api,'offerAvailability')>0 then return; end if;
 if strpos(api,anchor)=0 or strpos(api,'fare.sponsor_visible')=0 then
   raise exception 'Unexpected fare offers API';
 end if;
 execute replace(api,anchor,anchor||availability);
end $upgrade$;
commit;
