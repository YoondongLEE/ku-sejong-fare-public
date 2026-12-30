// 서버 시각을 바꾸지 않고 마감 기준만 이동한다. 각 시점은 같은 초기 데이터에서 독립적으로 시작한다.
import assert from "node:assert/strict";
import { withSchema } from "./catalog.mjs";

await withSchema(async (db) => {
  const check = async (expr) =>
    assert.equal(
      (await db.query("select (" + expr + ") as ok from events where id=1"))
        .rows[0].ok,
      true,
      expr,
    );
  await db.exec(`
   update events set starts=now()-interval '50 days', notice='test', venue='test',
      policy='test', contact='test', sharing=true where id=1;
   insert into profiles(uid,role,email_key) values ('a','admin','a'),('s','student','s');
   insert into verifications(owner,status) values ('s','APPROVED');
   insert into fare_requests(id,owner,direction,legs,amount,status) values (1,'s','오는 길','[]',100,'OPEN'),(2,'s','귀가','[]',100,'RECEIVED');
   insert into evidence(obj,owner,kind,req) values(gen_random_uuid(),'s','request',1);
   insert into assembly_posts(author,caption,photos,consent,state) values('x','',1,'public-story-v1','live');
   insert into payout_accounts(req,cipher) values(1,'test');
 `);

  // 신고용 계좌는 마감 미정 상태에서 실제 계좌 변경 RPC를 통과시켜 만료 시각을 검사한다.
  await db.exec(`
   select public.fare_guard('s','s','changeAccount',
     jsonb_build_object('key',gen_random_uuid(),'id',id,'created',created,'accountVersion',account_version,
       'accountConsent','matched-account-v1','cipher','new-test',
       'disputeConsent','dispute-account-v2','disputeCipher','test-report'),false)
   from fare_requests where id=1;
 `);
  await check(
    "deadline is null and purge is null and exists(select from dispute_accounts where req=1 and expires=consent_at+interval '168 hours')",
  );
  console.log("마감 미정 시 계좌 보관 기한 확인");

  // 마감 전 대기 건과 완료 건을 함께 두고 원본 삭제 응답이 지연된 상태를 검사한다.
  for (const hours of [121, 167, 168, 169, 719, 720, 721]) {
    await db.exec("begin");
    try {
      await db.query(
        "update events set deadline=now()-make_interval(hours=>$1::int) where id=1",
        [hours],
      );
      await db.exec(`
     select public.fare_guard(null,null,'expire','{}',true);
     select public.fare_guard(null,null,'clean','{}',true);
    `);
      await check(
        "purge=deadline+interval '168 hours' and exists(select from assembly_posts where state='live')",
      );
      await check(
        `(select count(*) from payout_accounts)=${hours < 168 ? 1 : 0} and (select count(*) from deletion_jobs)=${hours < 168 ? 0 : 1}`,
      );
      await check(
        `(select count(*) from fare_requests)=${hours < 720 ? 2 : 0} and (select count(*) from final_report)=${hours < 720 ? 0 : 1}`,
      );
      if (hours >= 720)
        await check(`exists(select from final_report where totals->>'won'='100' and auth_finished is null)
     and exists(select from evidence where blocked and owner is null and req is null)
     and not exists(select from profiles where role='student')`);
      console.log("후원 마감 후 " + hours + "시간 확인");
    } finally {
      await db.exec("rollback");
    }
  }
});
