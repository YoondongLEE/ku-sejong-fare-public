-- Extend only the administrator's request queue. Keep one row per reservation.
begin;
do $migration$
declare
  api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
  anchor text := $old$'rid',z.id,'sent',z.sent_at is not null$old$;
  fields text := $new$,'openedAt',z.seen,
    'fixReason',case when z.active then z.fix_reason end,
    'corrected',z.active and z.corrected_key is not null$new$;
begin
  if strpos(api,anchor || fields)>0 then return; end if;
  if array_length(string_to_array(api,anchor),1)<>2
     or strpos(api,$check$'goal',case when z.portion is not null then x.amount end$check$)=0
     or strpos(api,$check$'openedAt',z.seen$check$)>0 then
    raise exception 'Unexpected admin queue definition. Check migration 041.';
  end if;
  execute replace(api,anchor,anchor || fields);
end
$migration$;
commit;
select case when strpos(pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure),
  $check$'openedAt',z.seen,$check$)>0 then 'ADMIN_TRANSFER_READY' else 'CHECK_MIGRATION' end as result;
