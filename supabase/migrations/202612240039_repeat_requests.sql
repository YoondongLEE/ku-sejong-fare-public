-- Allow independent trips in either direction. Compatible with and without 037.
begin;
set local lock_timeout='4s';
select id from fare.events where id=1 for update;
do $upgrade$
declare
 api text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 invite text;
 original text; replacement text;
 trip text:=$q$b->'legs'$q$;
begin
 if strpos(api,'''repeatRequestVersion''')>0 then return; end if;
 if strpos(api,'perform fare.save_dispute_account(n,b,stamp,')=0 or
    strpos(api,'select * into e from events for update')=0 then
   raise exception 'Expected serialized fare API with account consent'; end if;
 if strpos(api,'taxiPreview')>0 then
   trip:=$q$case when b ? 'taxiMode' then jsonb_set(b->'legs','{0,won}',to_jsonb(cost)) else b->'legs' end$q$;
   invite:=pg_get_functiondef('fare.taxi_invite(text,text)'::regprocedure);
   original:=$q$from fare_requests q where q.owner=student and q.direction=g.direction$q$;
   if strpos(invite,original)=0 then raise exception 'Unexpected taxi invitation'; end if;
   execute replace(invite,original,$q$from taxi_shares mine join fare_requests q on q.id=mine.req
      where q.owner=student and mine.receipt=g.receipt$q$);
 end if;

 -- Reuse existing hashes until their scheduled purge. Never track the attendance photo as a receipt.
 alter table fare.seen_images add column receipt_req int references fare.fare_requests(id) on delete set null;
 update fare.seen_images h set receipt_req=m.req from fare.evidence m
   where h.obj=m.obj and m.kind='request' and m.slot>0 and not m.blocked;
 drop index fare.one_current_direction;
 create index fare_requests_by_owner on fare.fare_requests(owner,id);
 for original,replacement in values
 ($q$'reportApplicantVersion',1$q$,$q$'repeatRequestVersion',1,'reportApplicantVersion',1$q$),
 ($q$'cancelVersion',case$q$,$q$'revisionVersion',case when q.owner=who and q.status='NEEDS_CHANGES' then q.created end,
     'cancelVersion',case$q$),
 ($q$from audit_log where actor=who and action='stage')>24$q$,
  $q$from audit_log where actor=who and action='stage'
       and (not coalesce(p.role='student' and ok,false) or created>stamp-interval '1 minute'))>24$q$),
 ($q$insert into fare_requests(owner,direction,legs,amount,status,created) values(who,b->>'direction',$q$,
  $q$-- Check under the event lock, before consuming a new request number.
    if exists(
      select from jsonb_array_elements_text(b->'files') with ordinality as files(file_id,pos)
      join evidence m on m.obj=file_id::uuid and m.owner=who and m.kind is null
      left join seen_images h on h.digest=m.digest
      left join fare_requests prior on prior.id=h.receipt_req and prior.owner=who
          and prior.status not in ('CANCELLED','NEEDS_CHANGES')
      where pos>1 and m.digest is not null
      group by m.digest having count(distinct pos)>1 or count(prior.id)>0
    ) then raise exception '409'; end if;
    if b->>'id' is not null then
      update fare_requests q set status='OPEN',legs=$q$||trip||$q$,amount=cost,reason=null,created=stamp
       where q.id=(b->>'id')::int and q.owner=who and q.direction=b->>'direction'
         and q.status='NEEDS_CHANGES' and b->'created'=to_jsonb(q.created)
         and not exists(select from reservations r0 where r0.req=q.id and r0.active)
       returning q.id into n;
    else
      insert into fare_requests(owner,direction,legs,amount,status,created) values(who,b->>'direction',$q$),
 ($q$on conflict(owner,direction) where status<>'CANCELLED' do update set status='OPEN',legs=excluded.legs,amount=excluded.amount,reason=null,created=stamp where fare_requests.status='NEEDS_CHANGES' returning id into n;$q$,
  $q$returning id into n;
    end if;$q$),
 ($q$insert into seen_images(obj,digest) select obj,digest from evidence where obj=objid and digest is not null$q$,
  $q$insert into seen_images(obj,digest,receipt_req) select obj,digest,case when kind='request' and slot>0 then req end
    from evidence where obj=objid and digest is not null$q$)
 loop
   if array_length(string_to_array(api,original),1) is distinct from 2 then
     raise exception 'Unexpected fare API near %',left(original,64);
   end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
select 'REPEAT_REQUESTS_READY' as result;
