-- 최초 배포 직전 11:02:24~11:06:54(KST)에 확인한 1회는 운영 DB에 이미 반영됐다.
-- 새로 구성한 DB에서도 같은 기준값을 사용하고, 이후 실시간 집계(visits)는 그대로 둔다.
begin;
update ku_visits.total set history = 10866 where singleton and history = 10865;

-- 12월 24일부터 27일 오전 9시 직전까지의 Cloudflare 방문 합계(준비·테스트 포함).
-- 기존 기준값이 일치할 때만 더해 재실행해도 중복되지 않게 한다.
update ku_visits.total set history = history + 3175 where singleton and history = 10866;
commit;
