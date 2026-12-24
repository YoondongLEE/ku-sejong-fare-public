-- Public counts only. Never include the admin report or individual records.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
  def text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
  marker text := $sql$if op='summary' then return result; end if;$sql$;
  counts text := $sql$if op in ('summary','me') then
   result:=result||jsonb_build_object('verifiedCounts',coalesce(
     (select jsonb_build_object('students',totals->'students','alumni',totals->'alumni')
        from fare.final_report where id=1),
     (select jsonb_build_object(
        'students',count(*) filter (where profile.role='student'),
        'alumni',count(*) filter (where profile.role='alumni'))
      from fare.verifications verification
      join fare.profiles profile on profile.uid=verification.owner
      where verification.status='APPROVED')
   ));
 end if;
 $sql$;
begin
  if strpos(def,counts)=0 then
    if strpos(def,marker)=0 or strpos(def,'''verifiedCounts''')>0 then
      raise exception 'Unexpected fare_api version';
    end if;
    execute replace(def,marker,counts||marker);
  end if;
end $upgrade$;
select 'VERIFIED_COUNTS_READY' as result,
       public.fare_api(null,null,'summary','{}'::jsonb,false)->'verifiedCounts' as counts;
commit;
