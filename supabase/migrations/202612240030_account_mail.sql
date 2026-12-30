-- Only new correction requests enter this outbox. Never store an address or payout data here.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
create table if not exists fare.account_mail (
  rid uuid primary key references fare.reservations(id) on delete cascade,
  delivery uuid not null unique default gen_random_uuid(),
  due timestamptz not null default clock_timestamp(),
  attempts int not null default 0
);
alter table fare.account_mail enable row level security;
revoke all on fare.account_mail from public, anon, authenticated;

create or replace function fare.queue_account_mail() returns trigger
language plpgsql set search_path=pg_catalog,fare as $$
begin
  if not new.active or new.fix_reason is null or new.sent_at is not null then
    delete from account_mail where rid=new.id;
  elsif old.fix_reason is null and new.account_preapproved and new.seen is not null then
    insert into account_mail(rid) values(new.id) on conflict(rid) do nothing;
  end if;
  return new;
end $$;
revoke all on function fare.queue_account_mail() from public, anon, authenticated;
create or replace trigger queue_account_mail after update of fix_reason,active,sent_at
on fare.reservations for each row execute function fare.queue_account_mail();

-- Service only. A lease covers a lost response or temporary Firebase / mail outage.
create or replace function public.fare_account_mail(action text, job uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,fare as $$
declare
  e events; j account_mail; stamp timestamptz:=clock_timestamp();
  student text; mail_key text;
begin
  select * into strict e from events where id=1;
  if stamp>=e.purge then
    delete from account_mail where stamp>=e.purge;
    return '{"stop":true}';
  end if;
  if action='ack' and job is not null then
    delete from account_mail where delivery=job and attempts>0;
    return '{}';
  end if;
  if action='claim' and job is null then
    select * into j from account_mail where due<=stamp and attempts<6
      order by due,delivery limit 1 for update skip locked;
  elsif action='check' and job is not null then
    select * into j from account_mail where delivery=job and attempts>0 and due>stamp;
  else raise exception '422';end if;
  if j.rid is null or not e.sharing then return '{}'; end if;
  select p.uid,p.email_key into student,mail_key
    from reservations r join fare_requests f on f.id=r.req join profiles p on p.uid=f.owner
    where r.id=j.rid and r.active and r.seen is not null and r.account_preapproved
      and r.fix_reason is not null and r.sent_at is null and f.status='REVEALED'
      and not f.reported and p.role='student';
  if not found then
    delete from account_mail where delivery=j.delivery;
    return '{}';
  end if;
  if action='check' then return jsonb_build_object('delivery',j.delivery); end if;
  update account_mail set attempts=attempts+1,
    due=stamp+make_interval(mins=>least(2<<attempts,30)) where delivery=j.delivery;
  return jsonb_build_object('delivery',j.delivery,'uid',student,'key',mail_key);
end $$;
revoke all on function public.fare_account_mail(text,uuid) from public,anon,authenticated;
grant execute on function public.fare_account_mail(text,uuid) to service_role;
commit;
select 'ACCOUNT_MAIL_READY' as result;
