-- Keep account identifiers internal. Each public identity and anonymous group
-- are counted independently, inside the existing public list visibility gate.
do $upgrade$
declare
 src text:=pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 anchor text:=$a$'publicLists',jsonb_build_object($a$;
 patch text:=$p$'guestbook',(
   with gifts as (
     select t.req,t.id,t.sponsor,t.sent_at,fare.completed_post(t.reservation) as post
     from fare_requests q cross join lateral (
       select z.req,z.id,z.sponsor,z.sent_at,z as reservation from reservations z left join disputes d on d.rid=z.id
       where z.req=q.id and (d.rid is null or d.resolved='paid')
         and ((q.multi_at is null and z.seen is not null) or (q.multi_at is not null and z.portion is not null and z.sent_at is not null))
       order by z.seen desc, z.id limit case when q.multi_at is null then 1 end
     ) t
     where q.status='RECEIVED' and not q.reported and not fare.part_hold(q.id)
   ), grouped as (
     select min(req) as first_req,min(id::text) as tie,
       jsonb_strip_nulls(jsonb_build_object('name',post->>'name','department',post->>'department','cohort',post->>'cohort',
         'count',count(*),'messages',coalesce(jsonb_agg(post->>'message' order by req,sent_at,id)
           filter(where nullif(trim(post->>'message'),'') is not null),'[]'::jsonb))) as signature
     from gifts group by sponsor,case when sponsor is null then id end,post->>'name',post->>'department',post->>'cohort'
   )
   select coalesce(jsonb_agg(signature order by first_req,tie),'[]'::jsonb) from grouped
 ),$p$;
begin
 if strpos(regexp_replace(src,'[[:space:]]+',' ','g'),regexp_replace(patch,'[[:space:]]+',' ','g'))>0 then return; end if;
 if array_length(string_to_array(src,anchor),1)<>2 or strpos(src,'''guestbook''')>0 or strpos(src,'''fundingVersion''')=0 then raise exception 'Unexpected fare summary'; end if;
 execute replace(src,anchor,anchor||patch);
 perform public.fare_api(null,null,'summary','{}'::jsonb,false);
end $upgrade$;
