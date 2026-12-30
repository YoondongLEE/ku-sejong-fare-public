-- 종료 화면의 방문 합계만 분리 보관한다. 회원·후원 자료와 조인하지 않는다.
begin;
create schema ku_visits;
revoke all on schema ku_visits from public, anon, authenticated;
create table ku_visits.total (
  singleton boolean primary key check (singleton),
  history bigint not null check (history >= 0),
  visits bigint not null default 0,
  tick timestamptz,
  hits integer not null default 0
);
revoke all on ku_visits.total from public, anon, authenticated;
alter table ku_visits.total enable row level security;
-- Cloudflare 방문 합계 10,851회에 2026-12-30 10:31:20~11:02:24 KST 직전 구간 14회를 더했다.
insert into ku_visits.total(singleton,history) values (true,10865);
-- 호출자는 합계를 읽거나 1만 더할 수 있다. 비정상적인 연속 증가에는 초당 상한을 둔다.
create function public.ku_visit_total(add_visit boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare
  moment timestamptz := date_trunc('second',statement_timestamp());
  result bigint;
begin
  if add_visit then
    update ku_visits.total set visits=visits+1,
      hits=case when tick=moment then hits+1 else 1 end, tick=moment
    where singleton and (tick is null or tick<moment or (tick=moment and hits<40))
    returning history+visits into result;
  end if;
  if result is null then
    select history+visits into result from ku_visits.total where singleton;
  end if;
  return result;
end $$;
revoke all on function public.ku_visit_total(boolean) from public, authenticated;
grant execute on function public.ku_visit_total(boolean) to anon;
commit;
