-- Preserve the single active reservation per request and per donor. Only settled
-- portions release the remainder. Old single-recipient consents are not converted.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
alter table fare.fare_requests add column if not exists multi_at timestamptz;
alter table fare.reservations add column if not exists portion int check(portion>0),
 add column if not exists paid_version int;
create index if not exists funded_parts on fare.reservations(req) where portion is not null;
create or replace function fare.funded(n int) returns int language sql stable set search_path=fare,pg_catalog as $$
 select coalesce(sum(z.portion),0)::int from reservations z left join disputes d on d.rid=z.id
 where z.req=n and z.portion is not null and z.sent_at is not null and (d.rid is null or d.resolved='paid')
$$;
create or replace function fare.part_hold(n int) returns boolean language sql stable set search_path=fare,pg_catalog as $$
 select exists(select from reservations z join disputes d on d.rid=z.id
 where z.req=n and z.portion is not null and z.sent_at is not null and d.resolved is null)
$$;
create or replace function fare.parts(n int) returns jsonb language sql stable set search_path=fare,pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('rid',z.id,'amount',z.portion,'at',z.sent_at,
 'post',fare.completed_post(z),'pending',d.rid is not null and d.resolved is null,'canReport',d.rid is null)
 order by z.sent_at desc),'[]') from reservations z left join disputes d on d.rid=z.id
 where z.req=n and z.portion is not null and z.sent_at is not null and d.resolved is distinct from 'unpaid'
$$;
revoke all on function fare.funded(int),fare.part_hold(int),fare.parts(int) from public,anon,authenticated,service_role;

-- Count each completed request once, and include partial transfers in the monetary totals.
create or replace function fare.totals() returns jsonb language sql stable set search_path=fare,pg_catalog as $$
 with ledger as (select id,owner,status,case when multi_at is not null then fare.funded(id)
   when status='RECEIVED' then amount else 0 end as paid from fare_requests),
 members as (select p.uid,p.role,v.status from profiles p left join verifications v on v.owner=p.uid where p.role<>'admin')
 select jsonb_build_object(
 'members',(select count(*) from members),
 'students',(select count(*) from members where role='student' and status='APPROVED'),
 'alumni',(select count(*) from members where role='alumni'),
 'applicants',count(distinct owner) filter(where status<>'CANCELLED'),
 'recipients',count(distinct owner) filter(where paid>0),
 'donors',(select count(distinct r.sponsor) from reservations r join ledger q on q.id=r.req
   left join disputes d on d.rid=r.id where r.seen is not null and (d.rid is null or d.resolved='paid')
    and ((r.portion is null and q.status='RECEIVED') or (r.portion is not null and r.sent_at is not null))),
 'completed',count(*) filter(where status='RECEIVED' and not fare.part_hold(id)),
 'unmatched',count(*) filter(where status='UNMATCHED'),
 'unconfirmed',count(*) filter(where status in ('REVEALED','SENT','DISPUTED') or fare.part_hold(id)),
 'won',coalesce(sum(paid),0),
 'average',coalesce(round(sum(paid)::numeric/nullif(count(distinct owner) filter(where paid>0),0)),0)) from ledger
$$;
revoke all on function fare.totals() from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 orig text; replacement text;
begin
 if strpos(api,'''fundingVersion''')>0 then return; end if;
 for orig,replacement in values
 ($q$'taxiSplitVersion',1$q$,$q$'fundingVersion',1,'storiesVersion',1$q$),
 ($q$if op in ('taxiPreview','taxiRequest') then$q$,$q$if op in ('taxiPreview','taxiRequest') then raise exception '409'; end if;
 if op in ('taxiPreview','taxiRequest') then$q$),
 ($q$fare.taxi_progress(q.id,op='me' and who=q.owner and accepting)$q$,$q$fare.taxi_progress(q.id,false)$q$),
 ($q$'total',(select coalesce(sum(amount),0) from fare_requests where status='RECEIVED'),
 'count',(select count(*) from fare_requests where status='RECEIVED'),$q$,
 $q$'total',(select coalesce(sum(case when multi_at is not null then fare.funded(id) else amount end),0)
  from fare_requests where status='RECEIVED' or multi_at is not null),
 'count',(select count(*) from fare_requests where status='RECEIVED' and not fare.part_hold(id)),$q$),
 ($q$where status='OPEN' and not reported and not ended$q$,$q$where status='OPEN' and not reported and not ended and not fare.part_hold(id)$q$),
 ($q$'amount',req.amount,$q$,$q$'amount',case when req.status='OPEN' then req.amount-fare.funded(req.id) else req.amount end,$q$),
 ($q$||case when req.reported then$q$,$q$||case when req.multi_at is null then '{}'::jsonb else
 jsonb_build_object('funded',fare.funded(req.id),'goal',req.amount,'sponsors',case when req.status='RECEIVED' and not req.reported
 then (select jsonb_agg(fare.completed_post(z) order by z.sent_at) from reservations z left join disputes d on d.rid=z.id
 where z.req=req.id and z.portion is not null and z.sent_at is not null and (d.rid is null or d.resolved='paid')) end) end
 ||case when req.reported then$q$),
 ($q$where req.status='RECEIVED' or (req.status='OPEN' and not req.reported and not ended)$q$,
  $q$where (req.status='RECEIVED' or (req.status='OPEN' and not req.reported and not ended)) and not fare.part_hold(req.id)$q$),
 ($q$'amount',q.amount,'status',q.status,$q$,
  $q$'amount',case when p.role='alumni' and q.multi_at is not null then coalesce(z.portion,q.amount-fare.funded(q.id)) else q.amount end,
     'status',case when p.role='alumni' and z.portion is not null and z.sent_at is not null then
       case when exists(select from disputes where rid=z.id and resolved is null) then 'DISPUTED' else 'RECEIVED' end
       when q.status in ('OPEN','RECEIVED') and fare.part_hold(q.id) then 'PART_HOLD' else q.status end,
     'goal',case when q.multi_at is not null then q.amount end,
     'funded',case when q.multi_at is not null then fare.funded(q.id) end,
     'held',fare.part_hold(q.id),'portion',z.portion,
     'parts',case when q.multi_at is not null and who=q.owner then fare.parts(q.id) end,
     'canEnable',q.multi_at is null and q.owner=who and q.status='OPEN' and not q.reported and not ended and exists(
       select from refund_acceptances h where h.req=q.id and h.accepted_at=q.created and h.account_consent='matched-account-v1'),$q$),
 ($q$'canDispute',q.status='RECEIVED'$q$,$q$'canDispute',q.multi_at is null and q.status='RECEIVED'$q$),
 ($q$'canThank',q.status='RECEIVED'$q$,$q$'canThank',q.status='RECEIVED' and not fare.part_hold(q.id)$q$),
 ($q$from fare_requests q left join reservations z on z.req=q.id and (z.active or q.status in ('RECEIVED','DISPUTED') and z.seen is not null and not exists(select from disputes d where d.rid=z.id and resolved='unpaid'))$q$,
 $q$from fare_requests q left join reservations z on z.req=q.id and (z.active or
   (q.multi_at is null and q.status in ('RECEIVED','DISPUTED') and z.seen is not null and not exists(select from disputes d where d.rid=z.id and resolved='unpaid'))
   or (z.portion is not null and z.sent_at is not null and not exists(select from disputes d where d.rid=z.id and resolved='unpaid')
    and ((op='me' and z.sponsor=who) or (who=q.owner and q.status='RECEIVED' and z.id=(
       select rr.id from reservations rr where rr.req=q.id and rr.sent_at is not null and rr.portion is not null
       and not exists(select from disputes d where d.rid=rr.id and resolved='unpaid') order by rr.sent_at desc limit 1)))))$q$),
 ($q$op='offers' and matching and q.status='OPEN' and not q.reported
       and fare.sponsor_visible$q$,$q$op='offers' and matching and q.status='OPEN' and not q.reported and not fare.part_hold(q.id)
       and fare.sponsor_visible$q$),
 ($q$where q.id=n and q.status='OPEN' and not q.reported and m.kind$q$,$q$where q.id=n and q.status='OPEN' and not q.reported and not fare.part_hold(q.id) and m.kind$q$),
 ($q$update fare_requests set posting=fare.public_note(b),reported=false where id=n;$q$,
 $q$if fare.funded(n)>0 and (b->>'fundingConsent' is distinct from 'multiple-v1' or cost<=fare.funded(n)) then raise exception '409';end if;
   update fare_requests set posting=fare.public_note(b),reported=false,
   multi_at=case when b->>'fundingConsent'='multiple-v1' then stamp end where id=n;$q$),
 ($q$amount=cost,reason=null,created=stamp$q$, $q$amount=cost,reason=null,created=stamp,account_version=q.account_version+1$q$),
 ($q$and q.status='NEEDS_CHANGES' and b->'created'=to_jsonb(q.created)$q$,
  $q$and q.status='NEEDS_CHANGES' and not fare.part_hold(q.id) and (fare.funded(q.id)=0 or q.amount=cost)
    and b->'created'=to_jsonb(q.created)$q$),
 ($q$if op='reserve' and (f.reported$q$,
 $q$if op='reserve' then
    if f.multi_at is not null then
     if fare.part_hold(n) or b->'remaining' is distinct from to_jsonb(f.amount-fare.funded(n)) or
        jsonb_typeof(b->'portion') is distinct from 'number' or (b->>'portion') !~ '^[1-9][0-9]{0,9}$'
        or (b->>'portion')::bigint > f.amount-fare.funded(n) then raise exception '409';end if;
    elsif b ? 'portion' then raise exception '409';end if;
 end if;
 if op='reserve' and (f.reported$q$),
 ($q$insert into reservations(req,sponsor,expires,posting,account_preapproved)
    values(n,who,stamp+$q$,$q$insert into reservations(req,sponsor,portion,expires,posting,account_preapproved)
    values(n,who,(b->>'portion')::int,stamp+$q$),
 ($q$update reservations set sent_at=stamp where id=r.id;$q$,
 $q$update reservations set sent_at=stamp,paid_version=f.account_version where id=r.id;$q$),
 ($q$if newstate='RECEIVED' then
    delete from payout_accounts$q$,
 $q$if newstate='RECEIVED' and r.portion is not null then
    update reservations set sent_at=coalesce(sent_at,stamp),paid_version=f.account_version,active=false where id=r.id;
    -- Pending disputes hold their portion until the outcome is known.
    select coalesce(sum(rr.portion),0) into cost from reservations rr where rr.req=n and rr.portion is not null and rr.sent_at is not null
      and not exists(select from disputes d where d.rid=rr.id and d.resolved='unpaid');
    if cost>f.amount then raise exception '409';end if;
    if cost<f.amount then
      update fare_requests set status=case when ended then 'UNMATCHED' else 'OPEN' end where id=n;
      perform notify_user(f.owner,'일부 후원금의 송금 완료가 표시됐습니다. 내 요청에서 금액을 확인하세요.');
      return '{"partial":true}';
    end if;
  end if;
  if newstate='RECEIVED' then
    delete from payout_accounts$q$),
 ($q$if op='cancel' and typ='request' then$q$,
  $q$if op='cancel' and typ='request' then
    if fare.funded(n)>0 or fare.part_hold(n) then raise exception '409';end if;$q$),
 ($q$elsif f.status='OPEN' and not ended then$q$,
  $q$elsif f.status='OPEN' and not ended and (fare.funded(n)>0 or fare.part_hold(n)) then
     perform block_files(f.owner,'request',n);
     delete from payout_accounts where req=n;
     update fare_requests set reported=false,status='UNMATCHED',posting=null,reason='신고 처리로 남은 금액의 매칭이 종료됐습니다.' where id=n;
   elsif f.status='OPEN' and not ended then$q$),
 ($q$if op='disputeAccount' then$q$,
 $q$if op='enableFunding' then
   if f.owner<>who or p.role<>'student' or not ok then raise exception '403';end if;
   if f.multi_at is not null or f.status<>'OPEN' or f.reported or ended or b->'created' is distinct from to_jsonb(f.created)
     or b->>'fundingConsent' is distinct from 'multiple-v1' or b->'accountVersion' is distinct from to_jsonb(f.account_version)
     or not exists(select from refund_acceptances h where h.req=n and h.actor=f.owner and h.accepted_at=f.created
        and h.rid is null and h.amount=f.amount and h.account_consent='matched-account-v1') then raise exception '409';end if;
   update fare_requests set multi_at=stamp where id=n;
   return '{}';
 end if;
 -- One dispute per transfer. A previously paid part can be challenged without
 -- invalidating a later donor's active reservation or revealing a changed account.
 if f.multi_at is not null and op in ('dispute','receive','unpaid') then
   select * into r from reservations where req=n and id=(b->>'rid')::uuid and sent_at is not null and portion is not null for update;
   if found then
     if op='dispute' and (admin_ok or (ok and who in (r.sponsor,f.owner))) then
       insert into disputes(rid) values(r.id);
       update fare_requests set thanks=null where id=n;
     elsif op='receive' and ok and who=f.owner then
       update disputes set resolved='paid' where rid=r.id and resolved is null;
       if not found then raise exception '409';end if;
     elsif op='unpaid' and admin_ok and b->'both'='true'::jsonb then
       update disputes set resolved='unpaid' where rid=r.id and resolved is null;
       if not found then raise exception '409';end if;
       update reservations set posting=null,sponsor_identity=null,sponsor_consent_at=null,sponsor_consent_version=null,sponsor_saved_at=null where id=r.id;
       if f.status='RECEIVED' then
         update fare_requests set status=case when ended then 'UNMATCHED' else 'NEEDS_CHANGES' end,
          reason='미입금이 확인됐습니다. 기존 총액으로 다시 제출하면 앞서 후원받은 금액을 제외하고 모집합니다.' where id=n;
       end if;
     else raise exception '403';end if;
     perform notify_user(f.owner,'분할 후원 신고 상태를 내 요청에서 확인하세요.');
     perform notify_user(r.sponsor,'분할 후원 신고 상태를 내 후원에서 확인하세요.');
     return '{}';
   end if;
 end if;
 if op='disputeAccount' then$q$),
 ($q$if f.status is distinct from 'DISPUTED' then raise exception '409';end if;$q$,
  $q$if f.status is distinct from 'DISPUTED' and not fare.part_hold(n) then raise exception '409';end if;$q$),
 ($q$where da.req=n and rr.id=(b->>'rid')::uuid$q$,
 $q$where da.req=n and rr.id=(b->>'rid')::uuid and (rr.paid_version is null or rr.paid_version=f.account_version)$q$),
 ($q$'direction',x.direction,'amount',x.amount,'status',x.status,'rid',z.id$q$,
 $q$'direction',x.direction,'amount',coalesce(z.portion,x.amount),'goal',case when z.portion is not null then x.amount end,
 'status',case when z.sent_at is not null and z.portion is not null then 'DISPUTED' else x.status end,'rid',z.id$q$),
 ($q$and x.status='DISPUTED' then coalesce(($q$,
  $q$and (x.status='DISPUTED' or (z.portion is not null and z.sent_at is not null)) then coalesce(($q$),
 ($q$'accountAvailable',e.sharing and z.seen$q$,
 $q$'accountAvailable',e.sharing and (z.paid_version is null or z.paid_version=x.account_version) and z.seen$q$),
 ($q$z.active or (x.status='DISPUTED' and z.sent_at is not null$q$,
  $q$z.active or ((x.status='DISPUTED' or z.portion is not null) and z.sent_at is not null$q$),
 ($q$where x.status in ('DISPUTED','REVEALED','SENT')$q$,
 $q$where x.status in ('DISPUTED','REVEALED','SENT') or (z.portion is not null and z.sent_at is not null)$q$),
 ($q$q.reported or q.status='DISPUTED'$q$,$q$q.reported or q.status='DISPUTED' or fare.part_hold(q.id)$q$),
 ($q$if f.status<>'RECEIVED' or f.reported or f.posting is null$q$,
 $q$if f.status<>'RECEIVED' or fare.part_hold(n) or f.reported or f.posting is null$q$),
 ($q$if item is not null then perform notify_user(r.sponsor,'후배가 감사 인사를 남겼습니다. 내 후원에서 확인하세요.'); end if;$q$,
 $q$if item is not null then perform notify_user(s.sponsor,'후배가 감사 인사를 남겼습니다. 내 후원에서 확인하세요.')
    from (select distinct z.sponsor from reservations z where z.req=n and z.sent_at is not null and
      not exists(select from disputes d where d.rid=z.id and d.resolved='unpaid')) s;end if;$q$)
 loop
   if array_length(string_to_array(api,orig),1)<>2 then raise exception 'Unexpected fare API near %',left(orig,80);end if;
   api:=replace(api,orig,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'FUNDING_READY' as result;
