-- Travel dates are checked by sponsors on the receipt. Keep paidAt as the payment/issue date.
begin;
set local lock_timeout='4s';
do $upgrade$
declare
  api text := pg_get_functiondef('public.fare_api(text,text,text,jsonb,boolean)'::regprocedure);
  previous text := $old$coalesce(b->>'category','') not in ('amount','repeat','route','other')$old$;
  revised text := $new$coalesce(b->>'category','') not in ('amount','repeat','route','travel_date','other')$new$;
begin
  if strpos(api,revised)=0 then
    if strpos(api,previous)=0 then raise exception 'Expected direct matching report validation from 018'; end if;
    execute replace(api,previous,revised);
  end if;
  alter table fare.request_reports drop constraint request_reports_category_check,
    add constraint request_reports_category_check
      check (category in ('amount','repeat','route','travel_date','other'));
end $upgrade$;
commit;
select 'TRAVEL_DATE_REPORTS_READY' as result;
