set search_path=fare,pg_catalog;
update events set starts=now()-interval '1 day',closes=now()+interval '2 days',deadline=now()+interval '3 days',purge=now()+interval '30 days',notice='예시 행사',contact='데모',policy='시연',venue='세종캠퍼스 교내 테니스장',cap=200000,intake=true,booking=true,sharing=true;
insert into profiles(uid,email_key,role,member) values ('s1','s1','student','s1'),('s2','s2','student',null),('d1','d1','alumni','d1'),('d2','d2','alumni','d2'),('d3','d3','alumni',null),('op','op','admin',null);
insert into profiles(uid,email_key,role,member) select 'test'||i,'test'||i,'student','test'||i from generate_series(1,98)i;
insert into verifications(owner,status) select uid,'APPROVED' from profiles where member is not null;
insert into attendance(owner,status) select uid,'APPROVED' from profiles where role='student' and member is not null;
insert into fare_requests(owner,direction,legs,amount,status)
select 'test'||i,case when i%2=0 then '귀가' else '오는 길' end,jsonb_build_array(jsonb_build_object('method',(array['버스','기차','지하철','택시'])[1+i%4],'route','조치원 → 서울','won',8000+i%12*1000)),8000+i%12*1000,case when i<=84 then 'RECEIVED' when i<=96 then 'OPEN' else 'UNMATCHED' end from generate_series(1,98)i;
insert into payout_accounts select id,'가상은행 · DEMO-ONLY · 김가상' from fare_requests where status<>'RECEIVED';
insert into evidence(obj,owner,kind,req,slot) select gen_random_uuid(),owner,'request',id,s from fare_requests cross join generate_series(0,1) s where status='OPEN';
update fare_requests set posting=jsonb_build_object('department','경영학부','cohort','26','message','총회에 함께할 수 있어 기쁩니다. 감사합니다!') where id in (96,84);
-- Synthetic requests use the current audience for proof viewing.
insert into refund_acceptances(actor,action_key,req,amount,version,accepted_at,publication)
select owner,gen_random_uuid(),id,amount,'refund-v1',created,'direct-v2' from fare_requests;
reset search_path;
