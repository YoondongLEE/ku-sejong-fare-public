-- The public feed is available before fare matching starts. Keep the member
-- endpoint and table grants private, and never serialize the underlying row.
begin;
set local lock_timeout='4s';

-- Existing free-form notes were written for members only.
alter table fare.carpools add column if not exists public_note boolean not null default false;
alter table fare.carpools alter column public_note set default true;

do $upgrade$
declare
 api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
 board text := pg_get_functiondef('fare.carpool_action(text,boolean,text,jsonb,timestamptz,timestamptz)'::regprocedure);
 anchor text := $q$if op='summary' then return result; end if;$q$;
 feed text := $q$if op='summary' then
   return result || jsonb_build_object('publicCarpools',coalesce((
     select jsonb_agg(jsonb_build_object(
       'id',c.id,'kind',c.kind,'origin',c.origin,'destination',c.destination,
       'departure',c.departure,'seats',c.seats,
       'note',case when c.public_note then c.note else '' end
     ) order by c.departure,c.id)
     from fare.carpools c
     where not c.closed and c.departure>stamp and (e.deadline is null or stamp<e.deadline)
       and (c.origin||' '||c.destination||' '||c.note) !~* 'kakao[.]com'
   ),'[]'::jsonb));
 end if;$q$;
begin
 if strpos(api,'''publicCarpools''')=0 then
   if strpos(api,anchor)=0 or strpos(api,'fare.carpool_action')=0 then
     raise exception 'Unexpected fare summary';
   end if;
   execute replace(api,anchor,feed);
 end if;
 -- Also reject bare invitation domains in public text, even without https://.
 if strpos(board,'|kakao[.]com')=0 then
   if strpos(board,'|www[.]')=0 then raise exception 'Unexpected carpool validation'; end if;
   execute replace(board,'|www[.]','|www[.]|kakao[.]com');
 end if;
end $upgrade$;
commit;
