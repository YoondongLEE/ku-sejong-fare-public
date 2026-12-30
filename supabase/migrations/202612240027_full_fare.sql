-- Use the sum of validated legs for new requests. Preserve existing amounts,
-- reservations and consent records, and keep the legacy events column inert.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,$q$b->'legs',cost,'OPEN',stamp$q$)>0 and strpos(api,'e.cap')=0 then return; end if;
 if strpos(api,'cost:=cost+(item->>''won'')::int;')=0 or strpos(api,'fare.receipt_ok(item)')=0 then
   raise exception 'Unexpected fare validation';
 end if;
 for original,replacement in values
 (' remaining bigint;', ''),
 (' and e.cap is not null', ''),
 ($q$'cap',e.cap,$q$, ''),
 ($q$   -- The event row lock above serializes both directions. Returned requests release capacity.
   select e.cap-coalesce(sum(q.amount),0) into remaining from fare_requests q
    where q.owner=who and q.direction<>(b->>'direction') and q.status not in ('NEEDS_CHANGES','CANCELLED');
   if remaining<=0 then raise exception '409'; end if;
$q$, ''),
 ($q$least(cost,remaining),'OPEN',stamp$q$, $q$cost,'OPEN',stamp$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,50); end if;
   api:=replace(api,original,replacement);
 end loop;
 if strpos(api,'e.cap')>0 or strpos(api,'remaining')>0 then raise exception 'Unexpected fare limit'; end if;
 execute api;
end $upgrade$;
commit;
