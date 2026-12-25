-- Optional second reading. Never store the image, OCR text or applicant details here.
begin;
set local lock_timeout='4s';
create table if not exists fare.vision_consent(
 obj uuid primary key references fare.evidence(obj) on delete cascade,
 version text not null check(version='vision-v1'),
 accepted_at timestamptz not null default now(), ticket uuid
);
create table if not exists fare.vision_control(
 id int primary key check(id=1), enabled boolean not null default true,
 probe text not null default 'pending', token uuid, started timestamptz
);
insert into fare.vision_control(id) values(1) on conflict do nothing;
create table if not exists fare.vision_counts(
 zone text not null, period date not null, units int not null check(units between 0 and 900),
 primary key(zone,period)
);
alter table fare.vision_consent enable row level security;
alter table fare.vision_control enable row level security;
alter table fare.vision_counts enable row level security;
revoke all on fare.vision_consent,fare.vision_control,fare.vision_counts from public,anon,authenticated,service_role;

create or replace function public.fare_vision(actor_uid text,action_name text,payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
 c vision_control; ctx jsonb; objs uuid[]; ticket_id uuid; cost int; z text; m date;
 stamp timestamptz; zones text[]:=array['Asia/Seoul','America/Los_Angeles','UTC'];
begin
 if action_name='consent' then
   if payload->>'version' is distinct from 'vision-v1' or
      jsonb_array_length(payload->'files') not between 1 and 3 then raise exception '422';end if;
   insert into vision_consent(obj,version)
    select obj,'vision-v1' from evidence e where e.owner=actor_uid and e.blocked and e.kind is null
     and e.created>=now()-interval '5 minutes' and payload->'files' ? e.obj::text
     on conflict do nothing;
   return '{}';
 end if;
 if not exists(select from profiles where uid=actor_uid and role='admin') then raise exception '403'; end if;
 if action_name in ('reserve','validate') then
   ctx:=public.fare_ocr(actor_uid,'context',payload);
   if ctx->>'obj' is null or ctx->>'duplicate' is distinct from 'false' or
      ctx#>>'{details,conflict}'='true' or ctx->>'kind' not in ('verify','request','attendance') then return '{}';end if;
   select array_agg(distinct item::uuid) into objs from jsonb_array_elements_text(payload->'files') item;
   if cardinality(objs) is distinct from jsonb_array_length(payload->'files') or cardinality(objs) not between 1 and 3
      or not (ctx->'ids' @> to_jsonb(objs)) then return '{}';end if;
   ticket_id:=(payload->>'lease')::uuid;
 end if;
 select * into c from vision_control where id=1 for update;
 if c.id is null or not c.enabled then return '{}';end if;
 stamp:=clock_timestamp();
 if action_name='probeResult' then
   update vision_control set probe=case when payload->>'result' in ('ready','denied','error') then payload->>'result' else 'error' end,token=null
    where id=1 and token=(payload->>'token')::uuid and probe='running' and started>stamp-interval '2 minutes';
   return '{}';
 elsif action_name='probe' then
   if c.probe<>'pending' then return '{}';end if;
   cost:=1;
 elsif action_name in ('reserve','validate') then
   if c.probe<>'ready' then return '{}';end if;
   cost:=cardinality(objs);
   if (select count(*) from vision_consent where obj=any(objs)
      and ticket is not distinct from (case when action_name='validate' then ticket_id end))<>cost then return '{}';end if;
   if action_name='validate' then return '{"ok":true}';end if;
 else raise exception '403';end if;

 -- Serialised reservations across all instances. No credits for errors or timeouts.
 foreach z in array zones loop
   m:=date_trunc('month',stamp at time zone z)::date;
   if date_trunc('month',(stamp+interval '2 minutes') at time zone z)::date<>m or
      exists(select from vision_counts where zone=z and period=m and units+cost>900) then return '{}';end if;
 end loop;
 foreach z in array zones loop
   insert into vision_counts values(z,date_trunc('month',stamp at time zone z)::date,cost)
     on conflict(zone,period) do update set units=vision_counts.units+excluded.units;
 end loop;
 if action_name='probe' then
   update vision_control set probe='running',started=stamp,token=gen_random_uuid() where id=1 returning token into ticket_id;
   return jsonb_build_object('token',ticket_id);
 end if;
 update vision_consent set ticket=ticket_id where obj=any(objs);
 return '{"ok":true}';
end $$;
revoke all on function public.fare_vision(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.fare_vision(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
select 'VISION_READY' result, enabled, probe from fare.vision_control;
