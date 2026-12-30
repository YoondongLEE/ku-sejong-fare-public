-- Limit new listing reports to open requests. Keep existing reports and payment disputes.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 previous text := $q$if f.reported or not (f.status='RECEIVED' or (f.status='OPEN' and not ended)) then raise exception '409'; end if;$q$;
 revised text := $q$if f.reported or f.status<>'OPEN' or ended then raise exception '409'; end if;$q$;
begin
 if strpos(api,revised)>0 and strpos(api,previous)=0 then return; end if;
 if strpos(api,previous)=0 then raise exception 'Unexpected report guard'; end if;
 execute replace(api,previous,revised);
end $upgrade$;
commit;
