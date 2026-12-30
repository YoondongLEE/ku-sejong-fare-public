-- For private cars, paidAt carries the drive date and won is the applicant's fuel cost.
-- Keep all existing ticket rules, proof access controls and RPC grants.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 receipt text := pg_get_functiondef('fare.receipt_ok(jsonb)'::regprocedure);
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 local_methods text := $q$method in ('택시','시내버스','지하철')$q$;
 public_methods text := $q$leg->>'method' in ('기차','버스','고속버스','시내버스','지하철','택시','비행기')$q$;
begin
 if strpos(receipt,'''자차''')>0 and strpos(api,'''자차''')>0 then return; end if;
 if strpos(receipt,local_methods)=0 or strpos(api,public_methods)=0 or strpos(api,'fare.receipt_ok(item)')=0 then
   raise exception 'Unexpected travel rules or public lists';
 end if;
 execute replace(receipt,local_methods,$q$method in ('택시','시내버스','지하철','자차')$q$);
 execute replace(api,public_methods,$q$leg->>'method' in ('기차','버스','고속버스','시내버스','지하철','택시','비행기','자차')$q$);
end $upgrade$;
commit;
