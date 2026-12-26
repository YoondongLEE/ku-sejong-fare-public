-- Independent member board. No participation records or payment data.
begin;
set local lock_timeout='4s';
create table if not exists fare.carpools (
 id serial primary key,
 owner text not null references fare.profiles(uid) on delete cascade,
 kind text not null check(kind in ('driver','rider')),
 origin text not null check(length(origin) between 1 and 40),
 destination text not null check(length(destination) between 1 and 40),
 departure timestamptz not null,
 seats int not null check(seats between 1 and 8),
 note text not null check(length(note)<=120),
 chat text not null check(chat ~ '^https://open[.]kakao[.]com/o/[a-zA-Z0-9_-]{1,80}$'),
 closed boolean not null default false,
 unique(owner,departure)
);
create index if not exists carpool_departure on fare.carpools(departure);
alter table fare.carpools enable row level security;
revoke all on fare.carpools from public,anon,authenticated,service_role;

-- Only fare_api calls this after checking the profile and email.
create or replace function fare.carpool_action(who text, is_admin boolean, op text,
 b jsonb, stamp timestamptz, deadline timestamptz)
returns jsonb language plpgsql set search_path=pg_catalog,fare as $$
declare
 dep timestamptz;
 start_at text := trim(b->>'origin');
 end_at text := trim(b->>'destination');
 msg text := trim(coalesce(b->>'note',''));
begin
 if op='carpools' then
   return jsonb_build_object('posts',coalesce((
     select jsonb_agg(jsonb_build_object('id',c.id,'mine',c.owner=who,'kind',c.kind,
       'origin',c.origin,'destination',c.destination,'departure',c.departure,
       'seats',c.seats,'note',c.note,'closed',c.closed,
       'chat',case when not c.closed then c.chat end) order by c.departure,c.id)
     from carpools c where c.departure>stamp and (not c.closed or c.owner=who or is_admin)
       and (deadline is null or stamp<deadline)
   ),'[]'::jsonb));
 end if;
 if op='carpoolDelete' then
   delete from carpools where id=(b->>'id')::int and (owner=who or is_admin);
   if not found then raise exception '409'; end if;
   return '{}';
 end if;
 if is_admin or stamp>=deadline then raise exception '403'; end if;
 if op='carpoolClose' and jsonb_typeof(b->'closed')='boolean' then
   update carpools set closed=(b->>'closed')::boolean
     where id=(b->>'id')::int and owner=who and departure>stamp;
   if not found then raise exception '409'; end if;
   return '{}';
 end if;
 if op<>'carpoolCreate' then raise exception '422'; end if;
 if not coalesce(
   b->>'kind' in ('driver','rider') and jsonb_typeof(b->'seats')='number'
   and b->>'seats' ~ '^[1-8]$' and start_at<>end_at
   and length(start_at) between 1 and 40 and length(end_at) between 1 and 40
   and length(msg)<=120 and (start_at||' '||end_at||' '||msg) !~* '[[:cntrl:]]|[0-9]([ .-]*[0-9]){6}|@|://|www[.]'
   and b->>'chat' ~ '^https://open[.]kakao[.]com/o/[a-zA-Z0-9_-]{1,80}$'
   and b->>'departure' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$',false)
   then raise exception '422'; end if;
 begin
   dep:=(b->>'departure')::timestamp at time zone 'Asia/Seoul';
 exception when invalid_datetime_format or datetime_field_overflow then raise exception '422';
 end;
 if dep<=stamp or dep>deadline then raise exception '422'; end if;
 insert into carpools(owner,kind,origin,destination,departure,seats,note,chat)
 values(who,b->>'kind',start_at,end_at,dep,(b->>'seats')::int,msg,b->>'chat');
 return '{}';
end $$;
revoke all on function fare.carpool_action(text,boolean,text,jsonb,timestamptz,timestamptz)
 from public,anon,authenticated,service_role;

-- Use the existing account checks, serialized writes, audit and cleanup job.
do $upgrade$
declare
 def text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(def,'fare.carpool_action')>0 then return; end if;
 if strpos(def,'fare.sponsor_visible')=0 then raise exception 'Apply 020 first'; end if;
 for original,replacement in values
 ($q$if op in ('summary','me','offers') then select$q$,
  $q$if op in ('summary','me','offers','carpools') then select$q$),
 ($q$if who is null and extra and op='clean' then$q$,
  $q$if who is null and extra and op='clean' then
   delete from fare.carpools where departure<=stamp or stamp>=e.deadline;$q$),
 ($q$admin_ok:=p.role='admin' and extra;$q$,
  $q$admin_ok:=p.role='admin' and extra;
 if op='carpools' then return fare.carpool_action(who,admin_ok,op,b,stamp,e.deadline); end if;$q$),
 ($q$if op='proof' then$q$,
  $q$if op in ('carpoolCreate','carpoolClose','carpoolDelete') then
   return fare.carpool_action(who,admin_ok,op,b,stamp,e.deadline);
 end if;
 if op='proof' then$q$)
 loop
   if strpos(def,original)=0 then raise exception 'Unexpected fare_api near %',left(original,50); end if;
   def:=replace(def,original,replacement);
 end loop;
 execute def;
end $upgrade$;
commit;
