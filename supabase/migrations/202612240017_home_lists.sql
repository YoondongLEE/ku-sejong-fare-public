-- The public summary uses the same opening time and statuses as the totals.
-- Keep private legs, identities and payment records out of the response.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 anchor text := $a$if op='summary' then return result; end if;$a$;
 lists text := $a$if op='summary' and schedule_ok and stamp>=e.starts
    and (e.purge is null or stamp<e.purge) and not exists(select from final_report where id=1) then
   select result||jsonb_build_object('publicLists',jsonb_build_object(
     'waiting',coalesce(jsonb_agg(item_row order by request_id desc) filter(where state='OPEN'),'[]'::jsonb),
     'completed',coalesce(jsonb_agg(item_row order by request_id desc) filter(where state='RECEIVED'),'[]'::jsonb)
   )) into result
   from (
     select req.id as request_id, req.status as state,
       jsonb_build_object('id',req.id,'direction',req.direction,'amount',req.amount,
         'methods',coalesce((
           select string_agg(leg->>'method',' · ' order by pos)
           from jsonb_array_elements(req.legs) with ordinality as trip(leg,pos)
           where leg->>'method' in ('기차','버스','고속버스','시내버스','지하철','택시','비행기')
         ),'')) as item_row
     from fare_requests req
     where req.status='RECEIVED' or (req.status='OPEN' and not ended)
   ) public_rows;
 end if;
 $a$;
begin
 if strpos(api,lists)>0 then return; end if;
 if strpos(api,anchor)=0 or strpos(api,'''publicLists''')>0 or strpos(api,'''verifiedCounts''')=0 then
   raise exception 'Unexpected fare summary';
 end if;
 execute replace(api,anchor,lists||anchor);
end $upgrade$;
select 'HOME_LISTS_READY' as result,
 (data ? 'publicLists') as lists_visible, data->>'starts' as opening
 from (select public.fare_api(null,null,'summary','{}'::jsonb,false) as data) sample;
commit;
