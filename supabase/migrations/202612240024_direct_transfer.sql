-- Consent is tied to this exact application and copied only to its own reservations.
-- Old submissions retain the per-reservation release and receipt steps.
begin;
alter table fare.refund_acceptances add column if not exists account_consent text;
alter table fare.reservations add column if not exists account_preapproved boolean not null default false,
 add column if not exists sent_at timestamptz;
alter table fare.fare_requests add column if not exists thanks text;

do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
begin
 if strpos(api,'''matched-account-v1''')>0 then return; end if;
 if strpos(api,'''withdrawSponsor''')=0 then raise exception 'Apply migration 023 first'; end if;
 for original,replacement in values
 ($q$(b->'termsAccepted') is distinct from 'true'::jsonb or$q$,
  $q$(b->>'accountConsent') is distinct from 'matched-account-v1' or
    (b->'termsAccepted') is distinct from 'true'::jsonb or$q$),
 ($q$insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at,publication)$q$,
  $q$insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at,publication,account_consent)$q$),
 ($q$stamp,b->>'publication' from fare_requests q where q.id=n;$q$,
  $q$stamp,b->>'publication',b->>'accountConsent' from fare_requests q where q.id=n;$q$),
 ($q$insert into reservations(req,sponsor,expires,posting) values(n,who,stamp+interval '15 minutes',fare.public_note(b-'cohort'-'department'));$q$,
  $q$insert into reservations(req,sponsor,expires,posting,account_preapproved)
    values(n,who,stamp+interval '15 minutes',fare.public_note(b-'cohort'-'department'),
      exists(select from refund_acceptances h where h.req=n and h.actor=f.owner and h.rid is null
        and h.accepted_at=f.created and h.version='refund-v1' and h.amount=f.amount
        and h.account_consent='matched-account-v1'));$q$),
 ($q$if op='consent' and who=f.owner then$q$,
  $q$if op='consent' and who=f.owner and not r.account_preapproved then$q$),
 ($q$and e.sharing and exists(select from consents where rid=r.id) then$q$,
  $q$and e.sharing and (r.account_preapproved or exists(select from consents where rid=r.id)) then$q$),
 ($q$'consent',c.rid is not null,$q$,
  $q$'consent',coalesce(z.account_preapproved,false) or c.rid is not null,
     'directTransfer',z.account_preapproved,'active',z.active,
     'thanks',case when q.status='RECEIVED' and not q.reported then q.thanks end,
     'canThank',q.status='RECEIVED' and not q.reported and q.posting is not null and z.sent_at is not null,
     'canDispute',q.status='RECEIVED' and z.sent_at is not null and not exists(select from disputes d where d.rid=z.id),$q$),
 ($q$'studentPost',req.posting,$q$,
  $q$'studentPost',req.posting,'thanks',case when req.status='RECEIVED' then req.thanks end,$q$),
 ($q$'studentPost',q.posting,
       'sponsorPost',(select z.posting$q$,
  $q$'studentPost',q.posting,'thanks',q.thanks,
       'sponsorPost',(select z.posting$q$),
 ($q$if op in ('sponsorPost','withdrawSponsor') then$q$,
  $q$if op='thank' then
   if p.role<>'student' or who<>f.owner then raise exception '403'; end if;
   if f.status<>'RECEIVED' or f.reported or f.posting is null then raise exception '409'; end if;
   select * into r from reservations where req=n and id=(b->>'rid')::uuid and sent_at is not null
     and not exists(select from disputes d where d.rid=reservations.id and d.resolved='unpaid') for update;
   if not found then raise exception '409'; end if;
   if jsonb_typeof(b->'message') is distinct from 'string' then raise exception '422'; end if;
   item:=fare.public_note(jsonb_build_object('message',b->'message'));
   update fare_requests set thanks=item->>'message' where id=n;
   if item is not null then perform notify_user(r.sponsor,'후배가 감사 인사를 남겼습니다. 내 후원에서 확인하세요.'); end if;
   return '{}';
 end if;
 if op in ('sponsorPost','withdrawSponsor') then$q$),
 ($q$update fare_requests set posting=null where posting is not null;$q$,
  $q$update fare_requests set posting=null,thanks=null where posting is not null or thanks is not null;$q$),
 ($q$update fare_requests set posting=null,reported=false where id=n;$q$,
  $q$update fare_requests set posting=null,thanks=null,reported=false where id=n;$q$),
 -- A post-transfer dispute must never reactivate a completed reservation:
 -- the sponsor may already have reserved another request.
 ($q$z.active or q.status='RECEIVED' and z.seen is not null$q$,
  $q$z.active or q.status in ('RECEIVED','DISPUTED') and z.seen is not null$q$),
 ($q$'status',x.status,'rid',z.id) from fare_requests x$q$,
  $q$'status',x.status,'rid',z.id,'sent',z.sent_at is not null) from fare_requests x$q$),
 ($q$z.req=x.id and z.active where x.status in ('DISPUTED','REVEALED','SENT')$q$,
  $q$z.req=x.id and (z.active or (x.status='DISPUTED' and z.sent_at is not null
     and exists(select from disputes d where d.rid=z.id and d.resolved is null))) where x.status in ('DISPUTED','REVEALED','SENT')$q$),
 ($q$select * into r from reservations where req=n and active and id=(b->>'rid')::uuid for update;$q$,
  $q$select * into r from reservations where req=n and id=(b->>'rid')::uuid
    and (active or (sent_at is not null and
      ((f.status='RECEIVED' and op='dispute' and not exists(select from disputes d where d.rid=reservations.id))
       or (f.status='DISPUTED' and op in ('unpaid','receive')
         and exists(select from disputes d where d.rid=reservations.id and d.resolved is null))))) for update;
  if not found then raise exception '409'; end if;$q$),
 ($q$elsif f.status='REVEALED' and op='sent' and who=r.sponsor then newstate:='SENT';$q$,
  $q$elsif f.status='REVEALED' and op='sent' and who=r.sponsor then
   if r.account_preapproved then
     update reservations set sent_at=stamp where id=r.id;
     newstate:='RECEIVED';
   else newstate:='SENT'; end if;
  elsif f.status='RECEIVED' and op='dispute' and r.sent_at is not null then
   insert into disputes(rid) values(r.id);
   update fare_requests set thanks=null where id=n;
   newstate:='DISPUTED';$q$),
 ($q$update disputes set resolved='unpaid' where rid=r.id;newstate:='OPEN';$q$,
  $q$update disputes set resolved='unpaid' where rid=r.id;
   if r.sent_at is not null then
     -- The old account and proofs have already been deleted. Require a fresh submission.
     if f.reported then raise exception '409'; end if;
     update fare_requests set posting=null,thanks=null,reason='미입금이 확인됐습니다. 신청 기간 내 계좌와 증빙을 다시 제출해 주세요.' where id=n;
     newstate:=case when ended then 'UNMATCHED' else 'NEEDS_CHANGES' end;
   else newstate:='OPEN'; end if;$q$),
 ($q$elsif f.status in ('SENT','REVEALED','DISPUTED') and who=f.owner and op='receive' then$q$,
  $q$elsif (f.status='DISPUTED' or (not r.account_preapproved and f.status in ('SENT','REVEALED'))) and who=f.owner and op='receive' then$q$),
 ($q$newstate:='RECEIVED';delete from payout_accounts where req=n;perform block_files(f.owner,'request',n);$q$,
  $q$newstate:='RECEIVED';$q$),
 ($q$if newstate='OPEN' then update reservations set active=false,posting=null$q$,
  $q$if newstate='RECEIVED' then
    delete from payout_accounts where req=n;
    perform block_files(f.owner,'request',n);
  end if;
  if newstate in ('OPEN','NEEDS_CHANGES','UNMATCHED') then update reservations set active=false,posting=null$q$),
 ($q$perform notify_user(f.owner,'내 요청 상태가 변경되었습니다.');$q$,
  $q$perform notify_user(f.owner,case when op='sent' and newstate='RECEIVED' then
    '후원자가 송금 완료를 표시했습니다. 은행 앱에서 입금을 확인하고 내 요청에서 감사 인사를 남길 수 있습니다.'
    else '내 요청 상태가 변경되었습니다.' end);$q$)
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,75);end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
