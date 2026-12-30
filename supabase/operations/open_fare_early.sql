-- Manual operation only. Run after an explicit decision to allow both
-- new applications and reservations before the scheduled opening.
-- This is outside migrations. Normal scheduled opening needs no SQL.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '10s';
do $open$
declare
  state jsonb;
begin
  perform 1 from fare.events where id=1
    and starts=timestamptz '2026-12-27 09:00:00+09'
    and intake and booking and sharing
    and closes is null and deadline is null and purge is null
    and budget-uploads>=4 for update;
  if not found or exists(select from fare.fare_requests)
     or exists(select from fare.reservations)
     or exists(select from fare.final_report)
  then raise exception 'Unexpected event settings or existing records'; end if;

  state := public.fare_guard(null,null,'summary','{}',false);
  if (state @> '{"registration":true,"intake":false,"booking":false,"sharing":true,"quotaLocked":false,"ended":false,"refundTerms":{"version":"refund-v1"}}') is not true
     or state ? 'publicLists' or state ? 'cap'
  then raise exception 'Not in pre-registration'; end if;

  update fare.events set starts=clock_timestamp()
    where id=1 and starts>clock_timestamp();
  if not found then raise exception 'Already past opening time'; end if;

  state := public.fare_guard(null,null,'summary','{}',false);
  if (state @> '{"intake":true,"booking":true,"sharing":true,"quotaLocked":false}') is not true
     or state->'publicLists' is distinct from '{"waiting":[],"completed":[]}'::jsonb
     or jsonb_typeof(state->'publicCarpools') is distinct from 'array'
  then raise exception 'Opening check failed'; end if;
end $open$;
commit;
select 'FARE_OPEN' as result, starts at time zone 'Asia/Seoul' as opened_kst
from fare.events where id=1;
