-- One receipt and one independent payout per meal or stay. No changes to past acceptances.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 receipt text:=pg_get_functiondef('fare.receipt_ok(jsonb)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'''expenseVersion''')>0 then return; end if;
 if strpos(api,'''repeatRequestVersion''')=0 or strpos(api,'fare.receipt_ok(item)')=0 then
   raise exception 'Expected repeat requests and receipt validation';
 end if;

 -- Existing edge contract is versioned by refund-v1. Keep its transport wording intact
 -- and record which additional scope of that version the applicant accepted.
 alter table fare.refund_terms add column expense_wording text;
 update fare.refund_terms set expense_wording=replace(wording,
   '지원 대상은 신청자가 실제로 이용하고 직접 부담한 교통비입니다. 예약만 한 표와 취소·환불된 금액은 지원 대상에서 제외합니다.',
   '지원 대상은 학생총회 참석을 위해 실제로 이용한 식비와 숙박비 중 본인이 직접 부담한 금액입니다. 예약만 한 내역과 취소·환불된 금액은 제외합니다.')
   where version='refund-v1' and wording like '지원 대상은 신청자가 실제로 이용하고 직접 부담한 교통비입니다. 예약만 한 표와 취소·환불된 금액은 지원 대상에서 제외합니다.%';
 if not found then raise exception 'Unexpected refund terms';end if;
 alter table fare.refund_acceptances add column expense_kind text check(expense_kind in ('식비','숙박비'));
 alter table fare.fare_requests drop constraint fare_requests_direction_check,
   add constraint fare_requests_direction_check check(direction in ('오는 길','귀가','식비','숙박비'));

 original:=$q$if paid::timestamp >$q$;
 if strpos(receipt,original)=0 then raise exception 'Expected local trip date rules';end if;
 -- Check the calendar date, without applying the travel window to other expenses.
 execute replace(receipt,original,$q$if method in ('식비','숙박비') then
   return paid::timestamp is not null;
 end if;
 if paid::timestamp >$q$);

 for original,replacement in values
 ($q$if coalesce(b->>'category','') not in ('amount','repeat','route','travel_date','other')$q$,
  $q$if (f.direction in ('식비','숙박비') and b->>'category'='travel_date')
   or coalesce(b->>'category','') not in ('amount','repeat','route','travel_date','other')$q$),
 ($q$'repeatRequestVersion',1$q$,$q$'expenseVersion',1,'repeatRequestVersion',1$q$),
 ($q$leg->>'method' in ('기차','버스','고속버스','시내버스','지하철','택시','비행기','자차')$q$,
  $q$leg->>'method' in ('기차','버스','고속버스','시내버스','지하철','택시','비행기','자차','식비','숙박비')$q$),
 ($q$for item in select * from jsonb_array_elements(b->'legs') loop$q$,
  $q$if b->>'direction' in ('식비','숙박비') then
      if b ? 'taxiMode' or jsonb_array_length(b->'legs') is distinct from 1
        or b->'legs'->0->>'method' is distinct from b->>'direction'
        then raise exception '422'; end if;
    elsif coalesce(b->>'direction','') not in ('오는 길','귀가')
       or exists(select from jsonb_array_elements(b->'legs') part where part->>'method' in ('식비','숙박비'))
      then raise exception '422'; end if;
    for item in select * from jsonb_array_elements(b->'legs') loop$q$),
 ($q$version,accepted_at,publication,account_consent)$q$,
  $q$version,accepted_at,publication,account_consent,expense_kind)$q$),
 ($q$stamp,b->>'publication',b->>'accountConsent' from fare_requests q where q.id=n;$q$,
  $q$stamp,b->>'publication',b->>'accountConsent',
       case when q.direction in ('식비','숙박비') then q.direction end from fare_requests q where q.id=n;$q$)
 loop
   if array_length(string_to_array(api,original),1) is distinct from 2 then
     raise exception 'Unexpected fare API near %',left(original,60);
   end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'EXPENSES_READY' as result;
