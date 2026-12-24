-- Apply once AFTER SETUP_ONCE.sql. No Cloudflare calls or subscription.
begin;

create table fare.r2_limits (
  metric text primary key check (metric in ('bytes','writes','reads')),
  allowance bigint not null check(allowance>0),
  reserved bigint not null default 0 check(reserved>=0),
  ceiling int not null default 80 check(ceiling in (80,85,90,95)),
  lock_id uuid,
  locked_at timestamptz,
  attempted bigint not null default 0,
  approved_floor bigint not null default 0,
  pending bigint not null default 0,
  approved_at timestamptz
);
insert into fare.r2_limits(metric,allowance) values
 ('bytes',10000000000),('writes',1000000),('reads',10000000);

create table fare.r2_daily (
  day date primary key,
  writes bigint not null default 0,
  reads bigint not null default 0
);
alter table fare.evidence add column stored_bytes int not null default 850000
  check(stored_bytes between 1 and 850000);
alter table fare.r2_limits enable row level security;
alter table fare.r2_daily enable row level security;
revoke all on fare.r2_limits, fare.r2_daily from public,anon,authenticated;

-- Lock the same event row first as the original RPC, including deletion and expiry.
-- Do not raise on budget denial: the lock must survive the HTTP 429 response.
create function public.fare_guard(who text,mail text,op text,b jsonb,extra boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
  q r2_limits;
  today date;
  usage_now jsonb;
  delta jsonb:='{}';
  sizes jsonb;
  part jsonb;
  used bigint;
  incoming bigint;
  threshold bigint;
  projected bigint;
  locked boolean;
  denied boolean:=false;
  owner_ok boolean:=false;
  data jsonb;

  next_limit int;
  admin_ok boolean;
  metrics jsonb:='[]';
  added bigint;
  locked_count int:=0;
begin
  -- Stage individual files only inside a preflighted batch.
  if op='stage' then raise exception '403'; end if;
  if op not in ('me','offers','summary','batch','file','approveQuota') then
    return public.fare_api(who,mail,op,b,extra);
  end if;
  perform 1 from events where id=1 for update;
  if not found or (select count(*) from r2_limits)<>3 then raise exception '503'; end if;
  today:=(clock_timestamp() at time zone 'UTC')::date;
  admin_ok:=coalesce(extra,false) and exists(
    select from profiles where uid=who and email_key=mail and role='admin'
  );
  -- ownerUid is injected by the trusted Edge handler only.
  owner_ok:=admin_ok and coalesce(who=b->>'ownerUid',false);
  if op='approveQuota' and not owner_ok then raise exception '403'; end if;
  if op='file' and not admin_ok then raise exception '403'; end if;
  if op='batch' then
    if not exists(select from profiles where uid=who and email_key=mail and role in ('student','alumni')) then raise exception '403'; end if;
    sizes:=b->'items';
    if jsonb_typeof(sizes) is distinct from 'array' or jsonb_array_length(sizes) not between 1 and 3 then raise exception '422'; end if;
    added:=0;
    for part in select value from jsonb_array_elements(sizes) loop
      if not coalesce((part->>'size')::int between 1 and 850000,false) then raise exception '422'; end if;
      added:=added+(part->>'size')::int;
    end loop;
    delta:=jsonb_build_object('writes',jsonb_array_length(sizes),'bytes',added);
  elsif op='file' then
    delta:='{"reads":1}';
  end if;

  -- Count in-flight and failed PUTs until the object's successful deletion.
  -- A rolling window of 32 UTC dates covers a monthly cycle straddling UTC days.
  select jsonb_build_object(
    'bytes',(select coalesce(sum(stored_bytes),0) from evidence),
    'writes',coalesce(sum(writes),0),'reads',coalesce(sum(reads),0))
    into usage_now from r2_daily where day>=today-31;
  locked:=exists(select from r2_limits where lock_id is not null);
  for q in select * from r2_limits order by allowance desc for update loop
    used:=(usage_now->>q.metric)::bigint+q.reserved;
    incoming:=coalesce((delta->>q.metric)::bigint,0);
    -- An oversized batch can trip the guard just below 80%. Keep its approval
    -- valid until the corresponding usage falls, even across page refreshes.
    if q.ceiling>80 and used<q.approved_floor and q.lock_id is null then
      update r2_limits set ceiling=80,approved_floor=0 where metric=q.metric;
      q.ceiling:=80;
    elsif q.ceiling>80 and used>=q.allowance*80/100 and q.approved_floor<q.allowance*80/100 then
      update r2_limits set approved_floor=q.allowance*80/100 where metric=q.metric;
    end if;
    threshold:=q.allowance*q.ceiling/100;
    projected:=used+case when locked then 0 else incoming end;
    if projected>threshold then denied:=true; end if;
    if q.lock_id is null and projected>=threshold then
      q.lock_id:=gen_random_uuid();
      q.locked_at:=clock_timestamp();
      q.attempted:=projected;
      q.pending:=case when projected>threshold then incoming else 0 end;
      update r2_limits set lock_id=q.lock_id,locked_at=q.locked_at,attempted=q.attempted,pending=q.pending where metric=q.metric;
      insert into audit_log values('system',q.lock_id,'r2_lock',q.metric||':'||projected,q.locked_at);
    end if;
    if q.lock_id is not null then
      locked_count:=locked_count+1;
      next_limit:=case
        when used<q.allowance*80/100 and used+q.pending<=q.allowance*80/100 then 80
        when used<threshold and used+q.pending<=threshold then q.ceiling
        else q.ceiling+5 end;
      if op='approveQuota' and q.lock_id=(b->>'lockId')::uuid then
        if next_limit>95 or next_limit is distinct from (b->>'ceiling')::int
           or used>=q.allowance*next_limit/100 then raise exception '409'; end if;
        update r2_limits set lock_id=null,locked_at=null,attempted=0,pending=0,approved_floor=least(used,q.allowance*80/100),approved_at=clock_timestamp(),ceiling=next_limit
          where metric=q.metric;
        insert into audit_log(actor,k,action,target) values(who,(b->>'key')::uuid,'r2_approve',q.metric||':'||q.lock_id||':'||next_limit);
        return jsonb_build_object('approved',q.metric);
      end if;
    else next_limit:=null;
    end if;
    metrics:=metrics||jsonb_build_array(jsonb_build_object(
      'metric',q.metric,'used',used,'reserved',q.reserved,'allowance',q.allowance,
      'ceiling',q.ceiling,'lockId',q.lock_id,'lockedAt',q.locked_at,'attempted',q.attempted,
      'approvedAt',q.approved_at,'next',next_limit));
  end loop;
  if op='approveQuota' then raise exception '409'; end if;
  if op in ('summary','me','offers') then
    data:=public.fare_api(who,mail,op,b,extra)||jsonb_build_object('quotaLocked',locked_count>0);
    if admin_ok and op='me' then
      data:=data||jsonb_build_object('quota',metrics,'quotaOwner',owner_ok);
    end if;
    return data;
  end if;
  if locked or denied then return '{"blocked":true}'; end if;

  if op='batch' then
    for part in select value from jsonb_array_elements(sizes) loop
      perform public.fare_api(who,mail,'stage',part||jsonb_build_object('key',gen_random_uuid()),extra);
      update evidence set stored_bytes=(part->>'size')::int where obj=(part->>'obj')::uuid;
    end loop;
    data:='{"admitted":true}';
  else
    data:=public.fare_api(who,mail,'file',b,extra);
    if jsonb_typeof(data) is distinct from 'string' then raise exception '409'; end if;
  end if;
  insert into r2_daily(day,writes,reads) values(today,coalesce((delta->>'writes')::int,0),coalesce((delta->>'reads')::int,0))
    on conflict(day) do update set writes=r2_daily.writes+excluded.writes,reads=r2_daily.reads+excluded.reads;
  return data;
end $$;
revoke all on function public.fare_guard(text,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.fare_guard(text,text,text,jsonb,boolean) to service_role;
-- Only the wrapper may issue stage/file permissions.
revoke execute on function public.fare_api(text,text,text,jsonb,boolean) from service_role;
commit;
select 'OK' as setup, count(*) as limits, min(ceiling) as stop_percent from fare.r2_limits;
