-- Preserve the existing API, including any closed rehearsal, and all grants.
begin;
do $fix$
declare
  definition text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
  old_sql text;
  new_sql text;
begin
  for old_sql,new_sql in values
    ($q$update events set uploads=uploads+1;$q$,$q$update events set uploads=uploads+1 where id=1;$q$),
    ($q$sharing=coalesce((b->>'sharing')::boolean,sharing);$q$,$q$sharing=coalesce((b->>'sharing')::boolean,sharing) where id=1;$q$),
    ($q$delete from payout_accounts;$q$,$q$delete from payout_accounts where stamp>=e.purge;$q$),
    ($q$delete from seen_images;$q$,$q$delete from seen_images where stamp>=e.purge;$q$)
  loop
    if strpos(definition,old_sql)>0 then
      definition:=replace(definition,old_sql,new_sql);
    elsif strpos(definition,new_sql)=0 then
      raise exception 'Unexpected fare_api version';
    end if;
  end loop;
  execute definition;
end $fix$;
commit;
select 'SCOPED_WRITES_OK' as result,intake,booking,sharing from fare.events where id=1;
