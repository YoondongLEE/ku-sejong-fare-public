-- Only new taxi legs require a count. Do not guess occupancy for older rides.
begin;
set local lock_timeout='4s';
create or replace function fare.taxi_passengers(leg jsonb) returns text
language sql immutable set search_path=pg_catalog as $$
  select case when leg->>'method'='택시'
    and jsonb_typeof(leg->'passengers')='number'
    and leg->>'passengers' ~ '^[1-9][0-9]?$'
    then leg->>'passengers' end
$$;
revoke all on function fare.taxi_passengers(jsonb) from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'fare.taxi_passengers(item)')>0 then return; end if;
 for original,replacement in values
  ($q$fare.receipt_ok(item)$q$,
   $q$fare.receipt_ok(item) and case when item->>'method'='택시'
      then fare.taxi_passengers(item) is not null else not (item ? 'passengers') end$q$),
  ($q$string_agg(leg->>'method',' · ' order by pos)$q$,
   $q$string_agg((leg->>'method')||coalesce(' '||fare.taxi_passengers(leg)||'명',''),' · ' order by pos)$q$),
  ($q$string_agg(x->>'method',' · ')$q$,
   $q$string_agg((x->>'method')||coalesce(' '||fare.taxi_passengers(x)||'명',''),' · ')$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',original; end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
