-- One shared receipt. Each person still owns one ordinary request and one payout.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
create table if not exists fare.taxi_groups(
 receipt uuid primary key, digest text not null unique,
 code text not null unique default upper(left(replace(gen_random_uuid()::text,'-',''),12)),
 direction text not null, trip jsonb not null, seats int not null check(seats between 2 and 99),
 total int not null check(total>=seats), closed boolean not null default false
);
create table if not exists fare.taxi_shares(
 req int primary key references fare.fare_requests on delete cascade,
 receipt uuid not null references fare.taxi_groups on delete cascade,
 seat int not null check(seat>0), unique(receipt,seat),
 proof_live boolean not null default true, accepted_at timestamptz not null,
 consent text not null check(consent='taxi-v1')
);
-- Preserve hashes of non-split taxi receipts even after a transfer removes the file.
create table if not exists fare.taxi_receipts(
 req int references fare.fare_requests on delete cascade, digest text, primary key(digest,req)
);
alter table fare.taxi_groups enable row level security;
alter table fare.taxi_shares enable row level security;
alter table fare.taxi_receipts enable row level security;
revoke all on fare.taxi_groups,fare.taxi_shares,fare.taxi_receipts from public,anon,authenticated,service_role;
insert into fare.taxi_receipts
 select q.id,m.digest from fare.fare_requests q join fare.evidence m on m.req=q.id
 where m.kind='request' and not m.blocked and m.slot>0 and m.digest is not null
   and q.legs->(m.slot-1)->>'method'='택시' on conflict do nothing;

-- Only slot 1 is shared. Project the receipt into the existing proof and admin checks.
create or replace view fare.visible_evidence as
 select obj,owner,kind,req,digest,blocked,slot from fare.evidence
 union all
 select m.obj,q.owner,'request',q.id,m.digest,m.blocked,1::smallint
 from fare.taxi_shares s join fare.fare_requests q on q.id=s.req
 join fare.evidence m on m.obj=s.receipt and m.kind='taxi' where s.proof_live;
revoke all on fare.visible_evidence from public,anon,authenticated,service_role;

create or replace function fare.taxi_progress(request_id int, show_invite boolean)
returns jsonb language sql stable set search_path=pg_catalog,fare as $fn$
 select jsonb_build_object('seat',s.seat,'seats',g.seats,'total',g.total,
   'joined',stats.joined,'completed',stats.completed,'waiting',stats.waiting)
   || case when show_invite and s.seat=1 and not g.closed and stats.joined<g.seats
        and not stats.flagged and exists(select from evidence m where m.obj=g.receipt and not m.blocked)
        then jsonb_build_object('code',g.code) else '{}'::jsonb end
 from taxi_shares s join taxi_groups g using(receipt)
 cross join lateral (
   select count(*) joined,count(*) filter(where q.status='RECEIVED') completed,
     count(*) filter(where q.status='OPEN' and not q.reported) waiting,bool_or(q.reported) flagged
   from taxi_shares other join fare_requests q on q.id=other.req where other.receipt=s.receipt
 ) stats where s.req=request_id
$fn$;

create or replace function fare.taxi_invite(invitation text, student text)
returns jsonb language sql stable set search_path=pg_catalog,fare as $fn$
 select jsonb_build_object('direction',g.direction,'trip',g.trip,'share',g.total/g.seats)
 from taxi_groups g join evidence m on m.obj=g.receipt and m.kind='taxi' and not m.blocked
 where g.code=invitation and not g.closed
   and (select count(*) from taxi_shares s where s.receipt=g.receipt)<g.seats
   and not exists(select from taxi_shares s join fare_requests q on q.id=s.req
       where s.receipt=g.receipt and q.reported)
   and not exists(select from fare_requests q where q.owner=student and q.direction=g.direction
       and q.status not in ('CANCELLED','NEEDS_CHANGES'))
$fn$;

-- A finished host can still invite riders until intake closes. Never resurrect
-- a deleted receipt on a late dispute or a new submission using an old request id.
create or replace function fare.release_taxi_receipts(target uuid, at_time timestamptz)
returns void language plpgsql set search_path=pg_catalog,fare as $fn$
begin
 with retired as (
  update evidence m set blocked=true from taxi_groups g,events e
  where e.id=1 and m.obj=g.receipt and m.kind='taxi' and not m.blocked
    and (target is null or g.receipt=target)
    and (g.closed or at_time>e.closes or at_time>=e.deadline or
      (select count(*) from taxi_shares s where s.receipt=g.receipt)=g.seats)
    and not exists(select from taxi_shares s where s.receipt=g.receipt and s.proof_live)
  returning m.obj)
 insert into deletion_jobs(obj) select obj from retired on conflict(obj) do update set due=now();
end $fn$;

create or replace function fare.on_taxi_status() returns trigger
language plpgsql set search_path=pg_catalog,fare as $fn$
declare member_row taxi_shares;
begin
 if new.status in ('CANCELLED','NEEDS_CHANGES') then
   delete from taxi_receipts where req=new.id;
   delete from taxi_shares where req=new.id returning * into member_row;
   if member_row.seat=1 or old.reported then
      update taxi_groups set closed=true where receipt=member_row.receipt;
   end if;
 elsif new.status in ('RECEIVED','UNMATCHED') then
   update taxi_shares set proof_live=false where req=new.id returning * into member_row;
 end if;
 if member_row.receipt is not null then
   perform release_taxi_receipts(member_row.receipt,clock_timestamp());
   delete from taxi_groups g where receipt=member_row.receipt
      and not exists(select from taxi_shares s where s.receipt=g.receipt);
 end if;
 return new;
end $fn$;
create or replace trigger taxi_status after update of status on fare.fare_requests
 for each row when (old.status is distinct from new.status) execute function fare.on_taxi_status();

-- Called after the normal file ownership, payment and consent checks, still under
-- the event lock. A failure rolls back the entire request including its account.
create or replace function fare.attach_taxi(request_id int, payload jsonb, stamp timestamptz)
returns void language plpgsql set search_path=pg_catalog,fare as $fn$
declare
 g taxi_groups; leg jsonb:=payload->'legs'->0; place int; receipt_file evidence;
begin
 if not (payload ? 'taxiMode') then
   for receipt_file in select * from evidence m where m.kind='request' and m.req=request_id
     and not m.blocked and m.slot>0 and m.digest is not null
     and payload->'legs'->(m.slot-1)->>'method'='택시'
   loop
     if exists(select from taxi_groups where digest=receipt_file.digest) then raise exception '409';end if;
     insert into taxi_receipts values(request_id,receipt_file.digest) on conflict do nothing;
   end loop;
   return;
 end if;
 if payload->>'taxiMode'='create' then
   update evidence set kind='taxi',req=null where obj=(payload->'files'->>1)::uuid
     and req=request_id and kind='request' and slot=1 and not blocked returning * into receipt_file;
   if receipt_file.digest is null or exists(select from taxi_receipts where digest=receipt_file.digest)
      or exists(select from taxi_groups where digest=receipt_file.digest) then raise exception '409';end if;
   insert into taxi_groups(receipt,digest,direction,trip,seats,total)
     values(receipt_file.obj,receipt_file.digest,payload->>'direction',leg,(leg->>'passengers')::int,(leg->>'won')::int)
     returning * into g;
   place:=1;
 else
   select * into g from taxi_groups where code=payload->>'taxiCode' and not closed for update;
   select i into place from generate_series(2,g.seats) i
     where not exists(select from taxi_shares s where s.receipt=g.receipt and s.seat=i) order by i limit 1;
   if place is null then raise exception '409';end if;
 end if;
 insert into taxi_shares(req,receipt,seat,accepted_at,consent)
   values(request_id,g.receipt,place,stamp,payload->>'taxiConsent');
end $fn$;
revoke all on function fare.taxi_progress(int,boolean),fare.taxi_invite(text,text),
 fare.release_taxi_receipts(uuid,timestamptz),fare.on_taxi_status(),fare.attach_taxi(int,jsonb,timestamptz)
 from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 applicant text:=pg_get_functiondef('fare.report_applicant(fare.fare_requests)'::regprocedure);
 invite text:=pg_get_functiondef('fare.taxi_invite(text,text)'::regprocedure);
 original text; replacement text;
begin
 -- Production can enable this feature after repeat requests (039). In that
 -- case limit participation per receipt, not per direction, even on reruns.
 if strpos(api,'''repeatRequestVersion''')>0 then
   original:=$q$from fare_requests q where q.owner=student and q.direction=g.direction$q$;
   if strpos(invite,original)=0 then raise exception 'Unexpected taxi invitation';end if;
   execute replace(invite,original,$q$from taxi_shares mine join fare_requests q on q.id=mine.req
      where q.owner=student and mine.receipt=g.receipt$q$);
 end if;
 if strpos(api,'taxiPreview')>0 then return; end if;
 if strpos(api,'fare.save_dispute_account')=0 or strpos(applicant,'from fare.evidence proof')=0 then
    raise exception 'Expected account and applicant migrations'; end if;
 execute replace(applicant,'from fare.evidence proof','from fare.visible_evidence proof');
 if strpos(api,'''repeatRequestVersion''')>0 then
   original:=$q$set status='OPEN',legs=b->'legs',amount=cost$q$;
   if strpos(api,original)=0 then raise exception 'Unexpected request correction';end if;
   api:=replace(api,original,$q$set status='OPEN',legs=case when b ? 'taxiMode' then jsonb_set(b->'legs','{0,won}',to_jsonb(cost)) else b->'legs' end,amount=cost$q$);
 end if;
 for original,replacement in values
 ($q$'reportApplicantVersion',1$q$,$q$'taxiSplitVersion',1,'reportApplicantVersion',1$q$),
 ($q$'id',q.id,'direction',q.direction,'amount',q.amount,'status',q.status,$q$,
  $q$'id',q.id,'direction',q.direction,'amount',q.amount,'status',q.status,
     'taxiSplit',fare.taxi_progress(q.id,op='me' and who=q.owner and accepting),$q$),
 ($q$),'')) ||case when req.reported$q$,
  $q$),'')||case when exists(select from taxi_shares ts where ts.req=req.id) then ' · 나눠 신청' else '' end) ||case when req.reported$q$),
 ($q$'amount',q.amount,'direction',q.direction,'status',q.status,'legs',q.legs$q$,
  $q$'amount',q.amount,'direction',q.direction,'taxiSplit',fare.taxi_progress(q.id,false),'status',q.status,'legs',q.legs$q$),
 ($q$jsonb_build_object('legs',x.legs,'direction',x.direction$q$,
  $q$jsonb_build_object('legs',x.legs,'taxiSplit',fare.taxi_progress(x.id,false),'direction',x.direction$q$),
 ($q$from evidence m where m.req=$q$,$q$from fare.visible_evidence m where m.req=$q$),
 ($q$from evidence m where m.owner=t.owner$q$,$q$from fare.visible_evidence m where m.owner=t.owner$q$),
 ($q$from evidence m join fare_requests q on q.id=m.req$q$,$q$from fare.visible_evidence m join fare_requests q on q.id=m.req$q$),
 ($q$exists(select from evidence m where m.obj=objid and not m.blocked$q$,
  $q$exists(select from fare.visible_evidence m where m.obj=objid and not m.blocked$q$),
 ($q$delete from fare.carpools where departure$q$,
  $q$perform fare.release_taxi_receipts(null,stamp);
   delete from fare.taxi_groups where stamp>=e.purge;
   delete from fare.taxi_receipts where stamp>=e.purge;
   delete from fare.carpools where departure$q$),
 ($q$if op='request' and (
    (b->>'accountConsent')$q$,
  $q$if op in ('taxiPreview','taxiRequest') then
    if not (accepting and ok and p.role='student') then raise exception '403';end if;
    if op='taxiPreview' then
      return coalesce(fare.taxi_invite(b->>'taxiCode',who),'{}'::jsonb);
    end if;
    if b->>'taxiConsent' is distinct from 'taxi-v1' or coalesce(b->>'taxiMode','') not in ('create','join')
       or jsonb_array_length(b->'legs') is distinct from 1 or fare.taxi_passengers(b->'legs'->0) is null
       or jsonb_typeof(b->'share') is distinct from 'number' then raise exception '422';end if;
    if b->>'taxiMode'='join' then
      item:=fare.taxi_invite(b->>'taxiCode',who);
      if item is null or item->'trip' is distinct from b->'legs'->0 or item->'direction' is distinct from b->'direction'
        or item->'share' is distinct from b->'share' then raise exception '409';end if;
    elsif b ? 'taxiCode' then raise exception '422';end if;
    op:='request';
  elsif op='request' and (b ?| array['taxiMode','taxiCode','taxiConsent','share']) then raise exception '422';
  end if;
  if op='request' and (
    (b->>'accountConsent')$q$),
 ($q$jsonb_array_length(b->'legs')+1=jsonb_array_length(b->'files')$q$,
  $q$jsonb_array_length(b->'legs')+(case when b->>'taxiMode'='join' then 0 else 1 end)=jsonb_array_length(b->'files')$q$),
 ($q$cost:=cost+(item->>'won')::int;
   end loop;$q$,
  $q$cost:=cost+(item->>'won')::int;
   end loop;
    if b ? 'taxiMode' then
      if (b->'legs'->0->>'passengers')::int not between 2 and cost then raise exception '422';end if;
      cost:=cost/(b->'legs'->0->>'passengers')::int +
        case when b->>'taxiMode'='create' then cost%(b->'legs'->0->>'passengers')::int else 0 end;
      if b->'share' is distinct from to_jsonb(cost) then raise exception '422';end if;
    end if;$q$),
 ($q$insert into fare_requests(owner,direction,legs,amount,status,created) values(who,b->>'direction',b->'legs',cost$q$,
  $q$insert into fare_requests(owner,direction,legs,amount,status,created) values(who,b->>'direction',
      case when b ? 'taxiMode' then jsonb_set(b->'legs','{0,won}',to_jsonb(cost)) else b->'legs' end,cost$q$),
 ($q$delete from deletion_jobs where obj=objid;
  end loop;$q$,
  $q$delete from deletion_jobs where obj=objid;
  end loop;
  if op='request' then perform fare.attach_taxi(n,b,stamp);end if;$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',original; end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'TAXI_SPLIT_READY' as result;
