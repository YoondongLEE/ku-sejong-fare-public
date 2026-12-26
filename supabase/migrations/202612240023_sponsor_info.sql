-- Optional attribution belongs to one reservation. No persistent account profile.
begin;
alter table fare.reservations
 add column if not exists sponsor_identity jsonb,
 add column if not exists sponsor_consent_at timestamptz,
 add column if not exists sponsor_consent_version text,
 add column if not exists sponsor_saved_at timestamptz;

create or replace function fare.sponsor_details(b jsonb) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare
 display_name text := nullif(trim(b->>'name'),'');
 details jsonb;
begin
 if not (b ? 'publication') then
   if b ?| array['department','cohort','name'] then raise exception '422'; end if;
   return null;
 end if;
 if b->>'publication' is distinct from 'sponsor-v1'
    or (display_name is not null and (jsonb_typeof(b->'name')<>'string'
        or length(display_name)>30 or display_name !~ '^[가-힣A-Za-z]+([ ·-][가-힣A-Za-z]+)*$'))
 then raise exception '422'; end if;
 details:=fare.public_note(jsonb_build_object('department',b->'department','cohort',b->'cohort'));
 if details is null or not (details ?& array['department','cohort']) then raise exception '422'; end if;
 return details || jsonb_strip_nulls(jsonb_build_object('name',display_name));
end $$;

create or replace function fare.completed_post(z fare.reservations) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select nullif(coalesce(z.posting,'{}'::jsonb) ||
   case when z.sponsor_consent_version='sponsor-v1' and z.sponsor_consent_at is not null
        then coalesce(z.sponsor_identity,'{}'::jsonb) else '{}'::jsonb end,'{}'::jsonb);
$$;
revoke all on function fare.sponsor_details(jsonb),fare.completed_post(fare.reservations) from public,anon,authenticated,service_role;

do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 original text; replacement text;
 clear_post text := 'posting=null,sponsor_identity=null,sponsor_consent_at=null,sponsor_consent_version=null,sponsor_saved_at=null';
begin
 if strpos(api,'''withdrawSponsor''')>0 then return; end if;
 for original,replacement in values
 ($q$select z.posting from reservations z where z.req=req.id$q$,
  $q$select fare.completed_post(z) from reservations z where z.req=req.id$q$),
 ($q$'sponsorPost',z.posting,'reported',q.reported,$q$,
  $q$'sponsorPost',case when not q.reported then
       case when q.status='RECEIVED' then fare.completed_post(z) else z.posting end end,
     'sponsorIdentity',case when z.sponsor=who then z.sponsor_identity end,
     'sponsorSavedAt',case when z.sponsor=who then z.sponsor_saved_at end,'reported',q.reported,$q$),
 ($q$if op='reserve' and f.reported then raise exception '409'; end if;$q$,
  $q$if op in ('sponsorPost','withdrawSponsor') then
   if p.role is distinct from 'alumni' then raise exception '403'; end if;
   select * into r from reservations where req=n and id=(b->>'rid')::uuid and sponsor=who for update;
   if not found then raise exception '409'; end if;
   if op='withdrawSponsor' then
     update reservations set sponsor_identity=null,sponsor_consent_at=null,sponsor_consent_version=null
       where id=r.id;
   else
     if not r.active or f.reported or not ((f.status='RESERVED' and stamp<r.expires)
       or f.status in ('REVEALED','SENT')) then raise exception '409'; end if;
     item:=fare.sponsor_details(b);
     update reservations set posting=fare.public_note(jsonb_build_object('message',b->'message')),
       sponsor_identity=item,sponsor_saved_at=stamp,
       sponsor_consent_at=case when item is not null then stamp end,
       sponsor_consent_version=case when item is not null then 'sponsor-v1' end
       where id=r.id;
   end if;
   return '{}';
 end if;
 if op='reserve' and (f.reported or f.status<>'OPEN' or not matching or
    exists(select from reservations where active and sponsor=who)) then raise exception '409'; end if;$q$),
 ($q$update reservations set active=false where active and seen is null$q$,
  'update reservations set active=false,'||clear_post||' where active and seen is null'),
 ($q$if newstate in ('OPEN','RECEIVED') then update reservations set active=false where id=r.id;end if;$q$,
  'if newstate=''OPEN'' then update reservations set active=false,'||clear_post||' where id=r.id;
   elsif newstate=''RECEIVED'' then update reservations set active=false where id=r.id;end if;'),
 ('update reservations set posting=null where req=n;',
  'update reservations set '||clear_post||' where req=n;'),
 ('update reservations set posting=null where posting is not null;',
  'update reservations set '||clear_post||' where posting is not null or sponsor_saved_at is not null or sponsor_identity is not null;')
 loop
   if strpos(api,original)=0 then raise exception 'Unexpected fare API near %',left(original,60);end if;
   api:=replace(api,original,replacement);
 end loop;
 execute api;
end $upgrade$;
commit;
