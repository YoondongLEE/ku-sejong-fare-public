-- Public gallery. Separate from private evidence, including expiry and cleanup.
do $bucket$ begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
   values('assembly-stories','assembly-stories',false,850000,array['image/jpeg'])
   on conflict(id) do nothing;
  if not exists(select from storage.buckets where id='assembly-stories' and not public) then raise exception 'bucket not private';end if;
 end if;
end $bucket$;
create table if not exists fare.assembly_posts(
 id uuid primary key default gen_random_uuid(), author text not null,
 caption text not null check(length(caption)<=160), photos int not null check(photos between 1 and 4),
 consent text not null check(consent='public-story-v1'), created timestamptz not null default now(),
 state text not null default 'draft' check(state in ('draft','live','removed'))
);
revoke all on fare.assembly_posts from public,anon,authenticated;
create or replace function public.fare_stories(who text,mail text,op text,b jsonb,extra boolean)
returns jsonb language plpgsql security definer set search_path=fare,pg_catalog as $$
declare p profiles; s assembly_posts; a text:=b->>'author'; k uuid:=(b->>'storyId')::uuid;
begin
 if op='stories' then
  return jsonb_build_object('posts',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'caption',caption,'count',photos,'created',floor(extract(epoch from created)*1000),
    'mine',coalesce(author=a,false)) order by created desc),'[]') from assembly_posts where state='live'));
 elsif op='storyPhoto' then
  if exists(select from assembly_posts where state='live' and id=k and (b->>'slot')::int between 0 and photos-1)
   then return '{"visible":true}';end if;
  return '{}';
 elsif op='storySweep' and who is null and extra then
  update assembly_posts set state='removed' where state='draft' and created<now()-interval '15 minutes';
  return jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'count',photos)),'[]')
     from (select * from assembly_posts where state='removed' order by created limit 8) r));
 elsif op='storyClean' and who is null and extra then
  delete from assembly_posts where id=k and state='removed';return '{}';
 end if;
 select * into p from profiles where uid=who and email_key=mail;
 if not found or nullif(a,'') is null then raise exception '403';end if;
 if op='storyDelete' then
   update assembly_posts set state='removed',caption='' where id=k and state='live' and
    (author=a or (extra and p.role='admin')) returning * into s;
   if not found then raise exception '403';end if;
   return jsonb_build_object('id',k,'count',s.photos);
 end if;
 if p.role<>'student' or not exists(select from verifications where owner=who and status='APPROVED')
   or not exists(select from events where intake and (deadline is null or deadline>now())) then raise exception '403';end if;
 if op='storyStage' then
   perform 1 from events for update;
   if (select count(*) from assembly_posts where author=a and created>now()-interval '1 hour')>=5
      or (select coalesce(sum(photos),0) from assembly_posts)+(b->>'count')::int>900 then raise exception '429'; end if;
   if b->>'consent' is distinct from 'public-story-v1' or coalesce((b->>'count')::int,0) not between 1 and 4
     or length(b->>'caption')>160 then raise exception '422';end if;
   insert into assembly_posts(author,caption,photos,consent) values(a,b->>'caption',(b->>'count')::int,b->>'consent') returning id into k;
   return jsonb_build_object('id',k);
 elsif op='storyPublish' then
   update assembly_posts set state='live' where id=k and author=a and state='draft' and created>now()-interval '15 minutes';
   if not found then raise exception '409';end if;
   return '{}';
 end if;
 raise exception '403';
end $$;
revoke all on function public.fare_stories(text,text,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.fare_stories(text,text,text,jsonb,boolean) to service_role;
notify pgrst,'reload schema';
select 'STORIES_READY' as result;
