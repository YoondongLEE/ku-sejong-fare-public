-- Account corrections retain the original reservation, evidence and amount.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
alter table fare.fare_requests add column if not exists account_version int not null default 0;
alter table fare.reservations
  add column if not exists fix_reason text check(fix_reason in ('number','bank','holder','missing')),
  add column if not exists corrected_key uuid;
do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'accountCorrectionVersion')>0 then return; end if;
 if strpos(api,'cancelVersion')=0 then raise exception 'Apply cancellation first'; end if;
 for original,replacement in values
 ($q$'screenVersion',2$q$,$q$'accountCorrectionVersion',1,'screenVersion',2$q$),
 ($q$'cancelVersion',case$q$,$q$'accountVersion',case when not q.reported and
      ((q.owner=who and q.status='OPEN' and not ended and z.id is null)
       or (q.status='REVEALED' and z.active and z.account_preapproved and who in (q.owner,z.sponsor)))
       then q.account_version end,
     'fixReason',case when q.status='REVEALED' and z.active and who in (q.owner,z.sponsor) then z.fix_reason end,
     'corrected',q.status='REVEALED' and z.active and z.corrected_key is not null,
     'cancelVersion',case$q$),
 ($q$if op='cancel' and typ='request' then$q$,
 $q$if op in ('requestAccountFix','changeAccount') then
   if not ok or f.reported or not e.sharing or b->'accountVersion' is distinct from to_jsonb(f.account_version)
      then raise exception '409'; end if;
   if f.status='OPEN' then
     if op<>'changeAccount' or ended or b->>'rid' is not null or f.created is null
        or b->'created' is distinct from to_jsonb(f.created)
        or exists(select from reservations where req=n and active) then raise exception '409';end if;
   elsif f.status='REVEALED' then
     select * into r from reservations where req=n and active and id=(b->>'rid')::uuid
       and account_preapproved and seen is not null and sent_at is null for update;
     if not found then raise exception '409';end if;
   else raise exception '409'; end if;

   if op='requestAccountFix' then
     if p.role<>'alumni' or who<>r.sponsor then raise exception '403';end if;
     if r.fix_reason is not null then raise exception '409';end if;
     if b->'unpaid' is distinct from 'true'::jsonb or coalesce(b->>'reason','') not in ('number','bank','holder','missing')
       then raise exception '422';end if;
     update reservations set fix_reason=b->>'reason' where id=r.id;
     perform notify_user(f.owner,'후원자가 수령 계좌 수정을 요청했습니다. 내 요청에서 계좌를 수정해 주세요.');
   else
     if p.role<>'student' or who<>f.owner then raise exception '403';end if;
     if f.status='REVEALED' and r.fix_reason is null then raise exception '409';end if;
     if b->>'accountConsent' is distinct from 'matched-account-v1' or nullif(trim(b->>'cipher'),'') is null
       then raise exception '422';end if;
     update payout_accounts set cipher=b->>'cipher' where req=n;
     if not found then raise exception '409';end if;
     update fare_requests set account_version=account_version+1 where id=n;
     if f.status='REVEALED' then
       update reservations set fix_reason=null,corrected_key=gen_random_uuid() where id=r.id;
       perform notify_user(r.sponsor,'신청자가 계좌를 수정했습니다. 내 후원에서 새 계좌를 확인해 주세요.');
     end if;
   end if;
   return '{}';
 end if;
 if op='cancel' and typ='request' then$q$),
 ($q$if f.status='RESERVED' and r.seen is null and stamp<r.expires then$q$,
 $q$if op in ('sent','reveal') and r.fix_reason is not null then raise exception '409';end if;
  if op='sent' and r.corrected_key is not null and b->>'revealKey' is distinct from r.corrected_key::text
    then raise exception '409';end if;
  if f.status='RESERVED' and r.seen is null and stamp<r.expires then$q$),
 ($q$if op='reveal' then return jsonb_build_object('cipher',$q$,
 $q$if op='reveal' then return jsonb_build_object('revealKey',r.corrected_key,'accountVersion',f.account_version,'cipher',$q$),
 ($q$if r.sent_at is not null then
     -- The old account$q$,
 $q$if r.fix_reason is not null then
     delete from payout_accounts where req=n;
     perform block_files(f.owner,'request',n);
     update fare_requests set posting=null,thanks=null,reason='기존 계좌를 사용할 수 없습니다. 계좌와 증빙을 다시 제출해 주세요.' where id=n;
     newstate:=case when ended then 'UNMATCHED' else 'NEEDS_CHANGES' end;
   elsif r.sent_at is not null then
     -- The old account$q$),
 ($q$if newstate='RECEIVED' then
    delete from payout_accounts$q$,
 $q$if newstate in ('RECEIVED','NEEDS_CHANGES','UNMATCHED','OPEN') and (r.fix_reason is not null or r.corrected_key is not null)
    then update reservations set fix_reason=null,corrected_key=null where id=r.id; end if;
  if newstate='RECEIVED' then
    delete from payout_accounts$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,60);end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'ACCOUNT_CORRECTION_READY' as result;
