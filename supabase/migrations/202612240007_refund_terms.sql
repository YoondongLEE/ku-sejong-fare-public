-- Apply after 006. Does not open intake or alter any existing dates or grants.
begin;
set local lock_timeout='3s';
create table fare.refund_terms (
 version text primary key,
 wording text not null
);
insert into fare.refund_terms values ('refund-v1',$terms$지원 대상은 신청자가 실제로 이용하고 직접 부담한 교통비입니다. 예약만 한 표와 취소·환불된 금액은 지원 대상에서 제외합니다.

신청자가 허위 또는 위·변조 증빙, 중복 신청, 취소·환불 등으로 지급받아야 할 금액보다 더 받은 경우, 초과 수령액을 해당 금액을 송금한 후원자에게 반환합니다.

신청자는 지원금 수령 후 취소·환불이 발생하면 지체 없이 운영자에게 알리고 초과 수령액을 정산합니다. 정당한 사유 없이 반환을 거부하는 경우 후원자는 민사상 반환 청구 등 법적 절차를 진행할 수 있습니다.$terms$);
-- A separate receipt per successful submission (including corrections) and reservation.
-- Existing 30-day cleanup deletes reservations and requests in that order.
create table fare.refund_acceptances (
 actor text not null references fare.profiles(uid),
 action_key uuid not null,
 req int not null references fare.fare_requests(id) on delete cascade,
 rid uuid unique references fare.reservations(id) on delete cascade,
 amount int not null check(amount>0),
 version text not null references fare.refund_terms(version),
 accepted_at timestamptz not null,
 primary key(actor,action_key)
);
create index refund_acceptances_req on fare.refund_acceptances(req);
alter table fare.refund_terms enable row level security;
alter table fare.refund_acceptances enable row level security;
revoke all on fare.refund_terms, fare.refund_acceptances from public, anon, authenticated, service_role;

do $upgrade$
declare
 def text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if to_regclass('fare.upload_trial') is not null or strpos(def,'''screenVersion'',2')=0 then
   raise exception 'Expected restored receipt v2 API';
 end if;
 for original,replacement in values
 ($q$if op='summary' then return result; end if;$q$,
  $q$result:=result||jsonb_build_object('refundTerms',(select to_jsonb(t) from refund_terms t where version='refund-v1'));
 if op='summary' then return result; end if;$q$),
 ($q$if op in ('verify','attendance','request') then$q$,
  $q$if op in ('request','reserve') and (
    (b->'termsAccepted') is distinct from 'true'::jsonb or
    (b->>'termsVersion') is distinct from 'refund-v1'
 ) then raise exception '422'; end if;
 if op in ('verify','attendance','request') then$q$),
 ($q$insert into fare_requests(owner,direction,legs,amount,status) values(who,b->>'direction',b->'legs',least(cost,remaining),'REVIEW')$q$,
  $q$insert into fare_requests(owner,direction,legs,amount,status,created) values(who,b->>'direction',b->'legs',least(cost,remaining),'REVIEW',stamp)$q$),
 ($q$insert into payout_accounts values(n,b->>'cipher');$q$,
  $q$insert into payout_accounts values(n,b->>'cipher');
   insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at)
   select who,(b->>'key')::uuid,n,q.amount,'refund-v1',stamp from fare_requests q where q.id=n;$q$),
 ($q$insert into reservations(req,sponsor,expires) values(n,who,stamp+interval '15 minutes');$q$,
  $q$if not exists(select from refund_acceptances h where h.req=n and h.actor=f.owner and h.rid is null
      and h.accepted_at=f.created and h.version='refund-v1' and h.amount=f.amount) then raise exception '409';end if;
  insert into reservations(req,sponsor,expires) values(n,who,stamp+interval '15 minutes') returning * into r;
  insert into refund_acceptances(actor,action_key,req,rid,amount,version,accepted_at)
  values(who,(b->>'key')::uuid,n,r.id,f.amount,'refund-v1',stamp);$q$),
 ($q$if why='AUTO_OCR_V1' then$q$,
  $q$if typ='request' and newstate='APPROVED' and (b->'usageChecked') is distinct from 'true'::jsonb then raise exception '422';end if;
 if why='AUTO_OCR_V1' then$q$)
 loop
   if strpos(def,original)=0 then raise exception 'Unexpected fare API: %',left(original,45); end if;
   def:=replace(def,original,replacement);
 end loop;
 execute def;
end $upgrade$;
commit;
select 'REFUND_TERMS_READY' as result, version from fare.refund_terms where version='refund-v1';
