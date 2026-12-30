-- Admin confirmation uses the existing receive endpoint. Never change ownership,
-- count the whole request for one part, or reopen a resolved dispute.
begin;
set local lock_timeout='4s';
do $migration$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 anchor text;
 replacement text;
begin
 if strpos(api,'''admin_receive''')>0 then return;end if;
 if strpos(api,'''openedAt'',z.seen')=0 then raise exception 'Apply 043 first';end if;
 for anchor,replacement in values
 ($old$if op='enableFunding' then$old$,
 $new$-- The request row is locked. Restrict an operator receipt to the exact
 -- open report shown in the admin UI, including its reservation and timestamp.
 if op='receive' and (admin_ok or typ='dispute' or b ? 'approve') then
   if admin_ok is not true then raise exception '403';end if;
   if typ is distinct from 'dispute' or b->'approve' is distinct from 'true'::jsonb
      or b ? 'both' then raise exception '422';end if;
   perform 1 from reservations rr join disputes dd on dd.rid=rr.id
     where rr.req=n and rr.id=(b->>'rid')::uuid and dd.resolved is null
       and to_jsonb(dd.created)=b->'created'
       and ((f.status='DISPUTED' and (rr.active or rr.sent_at is not null))
         or (f.multi_at is not null and rr.portion is not null and rr.sent_at is not null))
     for update of rr,dd;
   if not found then raise exception '409';end if;
   update audit_log set action='admin_receive' where actor=who and k=(b->>'key')::uuid
     and action='receive' and target=b->>'rid';
   if not found then raise exception '409';end if;
 end if;
 if op='enableFunding' then$new$),
 ($old$elsif op='receive' and ok and who=f.owner then$old$,
 $new$elsif op='receive' and (admin_ok or (ok and who=f.owner)) then$new$),
 ($old$elsif (f.status='DISPUTED' or (not r.account_preapproved and f.status in ('SENT','REVEALED'))) and who=f.owner and op='receive' then
   update disputes set resolved='paid' where rid=r.id;$old$,
 $new$elsif op='receive' and ((f.status='DISPUTED' and (admin_ok or who=f.owner))
     or (who=f.owner and not r.account_preapproved and f.status in ('SENT','REVEALED'))) then
   update disputes set resolved='paid' where rid=r.id and resolved is null;
   if f.status='DISPUTED' and not found then raise exception '409';end if;$new$)
 loop
   if array_length(string_to_array(api,anchor),1)<>2 then
     raise exception 'Unexpected fare API near %',left(anchor,70);
   end if;
   api:=replace(api,anchor,replacement);
 end loop;
 execute api;
end $migration$;
commit;
select case when strpos(pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure),
  $check$update audit_log set action='admin_receive'$check$)>0 then 'ADMIN_RECEIVE_READY' else 'CHECK_MIGRATION' end as result;
