-- 비용 항목 분리 모형. 메모리 DB에서만 사용하며 서비스의 테이블과 RPC는 변경하지 않는다.
create schema study;

create table study.profiles (
  uid text primary key,
  role text not null check (role in ('student','alumni','admin'))
);

create table study.fare_requests (
  id integer primary key,
  owner text not null references study.profiles(uid),
  direction text not null check (direction in ('오는 길','귀가','식비','숙박비')),
  amount integer not null check (amount > 0),
  -- 상세 정리 후에도 총액은 통계 확정까지 보존할 수 있다.
  details_removed_at timestamptz
);

create table study.request_items (
  req integer references study.fare_requests(id) on delete cascade,
  seq smallint check (seq between 1 and 3),
  method text not null check (method in ('기차','고속버스','비행기','택시','시내버스','지하철','자차','식비','숙박비')),
  route text not null check (length(trim(route)) between 2 and 80),
  paid_at timestamp not null,
  won integer not null check (won between 1 and 99999999),
  passengers integer,
  primary key (req, seq),
  check (case when method='택시' then passengers is not null and passengers between 1 and 99
              else passengers is null end)
);

-- 한 트랜잭션 안에서 여러 항목을 바꾸는 동안은 일시적으로 금액이 다를 수 있다.
-- 최종 행을 다시 읽어 합계와 순번을 검증한다. 항목 이동 시 양쪽 신청을 모두 검사한다.
create function study.check_items() returns trigger language plpgsql as $$
declare
  keys integer[];
  parent study.fare_requests;
  items integer;
  last_seq integer;
  total bigint;
  compatible boolean;
begin
  if tg_table_name='fare_requests' then
    keys := array[new.id];
  elsif tg_op='INSERT' then
    keys := array[new.req];
  elsif tg_op='DELETE' then
    keys := array[old.req];
  else
    keys := array[old.req,new.req];
  end if;
  for parent in select * from study.fare_requests where id=any(keys) order by id for update loop
    select count(*), max(seq), sum(won),
      bool_and(case when parent.direction in ('식비','숙박비') then method=parent.direction
                    else method not in ('식비','숙박비') end)
      into items,last_seq,total,compatible from study.request_items where req=parent.id;
    if parent.details_removed_at is not null then
      if items<>0 then raise exception 'purged request has items' using errcode='23514'; end if;
    elsif items=0 or last_seq<>items or total<>parent.amount or not compatible
        or (parent.direction in ('식비','숙박비') and items<>1) then
      raise exception 'invalid request items or total' using errcode='23514';
    end if;
  end loop;
  return null;
end $$;

create constraint trigger check_request after insert or update on study.fare_requests
  deferrable initially deferred for each row execute function study.check_items();
create constraint trigger check_item after insert or update or delete on study.request_items
  deferrable initially deferred for each row execute function study.check_items();

-- 신청 내용에 대한 신고와 특정 송금에 대한 신고를 서로 다른 키로 유지한다.
create table study.request_reports (
  id uuid primary key default gen_random_uuid(),
  req integer not null references study.fare_requests(id) on delete cascade,
  reporter text not null references study.profiles(uid),
  resolution text check (resolution in ('dismiss','remove'))
);
create unique index open_report on study.request_reports(req) where resolution is null;

-- 분할 동의된 신청만 재현한다. 기존 단독 후원과 구형 예약의 NULL 값은 변환하지 않는다.
create table study.reservations (
  id uuid primary key default gen_random_uuid(),
  req integer not null references study.fare_requests(id),
  sponsor text not null references study.profiles(uid),
  portion integer not null check (portion>0),
  active boolean not null default true,
  sent_at timestamptz
);
create unique index one_offer on study.reservations(req) where active;
create unique index one_sponsor on study.reservations(sponsor) where active;

create table study.disputes (
  rid uuid primary key references study.reservations(id),
  resolved text check (resolved in ('paid','unpaid'))
);

-- 집계 단위는 신청 한 건이다. 비용 행과 예약 행을 직접 조인하면 송금액이 중복된다.
create view study.funding_summary as
with costs as (
  select req, sum(won)::int as item_total from study.request_items group by req
), payments as (
  select r.req,
    sum(r.portion) filter (where r.sent_at is not null
      and (d.rid is null or d.resolved='paid'))::int as funded,
    bool_or(r.sent_at is not null and d.rid is not null and d.resolved is null) as on_hold
  from study.reservations r
  left join study.disputes d on d.rid=r.id
  group by r.req
)
select q.id, q.amount, c.item_total, coalesce(p.funded,0) as funded, coalesce(p.on_hold,false) as on_hold
from study.fare_requests q
left join costs c on c.req=q.id
left join payments p on p.req=q.id;
