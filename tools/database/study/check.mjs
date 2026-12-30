// 실제 마이그레이션과 별도 study 스키마에 동일한 가상 사례를 넣어 비교한다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withSchema } from "../catalog.mjs";

await withSchema(async (db) => {
  const rows = async (sql) => (await db.query(sql)).rows;
  await db.exec(readFileSync(new URL("./model.sql", import.meta.url), "utf8"));
  // 전체 설계안은 기존 테이블에 study가 제안한 테이블만 더한다.
  // 비용 항목이 실제 스키마로 이동하면 검토서의 링크와 설명도 다시 확인한다.
  const catalog =
    await rows(`select tablename as name, bool_or(schemaname = 'fare') as existing
    from pg_tables where schemaname in ('fare','study') group by tablename`);
  const names = catalog.map(({ name }) => name).sort();
  const links = catalog
    .map(({ name, existing }) =>
      existing
        ? `[${name}](database/tables.md#${name})`
        : `[${name}](../tools/database/study/model.sql)`,
    )
    .sort();
  const read = (file) =>
    readFileSync(
      new URL("../../../docs/database/" + file, import.meta.url),
      "utf8",
    );
  const reviewed = [
    ...read("../DATABASE.md").matchAll(/^\| (\[[a-z_0-9]+\]\([^)]+\)) \|/gm),
  ];
  const labels = [
    ...read("proposed-erd.svg").matchAll(/<text\b[^>]*>([a-z_0-9]+)<\/text>/g),
  ];
  assert.deepEqual(
    reviewed.map((m) => m[1]).sort(),
    links,
    "정규화 검토서의 테이블과 링크",
  );
  assert.deepEqual(
    labels.map((m) => m[1]).sort(),
    names,
    "전체 ERD의 테이블 이름",
  );
  console.log(`설계안 검토서와 전체 ERD의 테이블 ${names.length}개 일치`);

  // 핵심 그림에 남긴 외래 키가 기존 스키마와 일치하는지 확인한다.
  const edges = async (schema) =>
    (
      await rows(`select t.relname||'.'||a.attname||' -> '||p.relname||'.'||b.attname as edge
 from pg_constraint k join pg_class t on k.conrelid=t.oid join pg_class p on k.confrelid=p.oid
 join pg_attribute a on a.attrelid=t.oid and a.attnum=k.conkey[1]
 join pg_attribute b on b.attrelid=p.oid and b.attnum=k.confkey[1]
 where k.contype='f' and t.relnamespace='${schema}'::regnamespace`)
    ).map((r) => r.edge);
  const original = await edges("fare"),
    proposal = await edges("study");
  assert.equal(proposal.length, 7);
  assert.deepEqual(
    proposal.filter((e) => !original.includes(e)),
    ["request_items.req -> fare_requests.id"],
  );
  console.log("외래 키 6개 유지, 비용 항목 관계 1개 추가");
  await db.exec(`
  insert into fare.profiles(uid,email_key,role) values ('s','s','student'),('a','a','alumni'),('b','b','alumni');
  insert into fare.fare_requests(id,owner,direction,amount,status,multi_at,legs) values
    (1,'s','오는 길',18000,'OPEN',now(),'[
     {"method":"기차","route":"A-B","paidAt":"2026-12-27T09:00","won":12000},
     {"method":"택시","route":"B-C","paidAt":"2026-12-27T10:00","won":6000,"passengers":2}]'),
    (2,'s','식비',8000,'OPEN',now(),'[{"method":"식비","route":"가상 식당","paidAt":"2026-12-27T12:00","won":8000}]');
  begin;
  insert into study.profiles select uid,role from fare.profiles;
  insert into study.fare_requests(id,owner,direction,amount) select id,owner,direction,amount from fare.fare_requests;
  insert into study.request_items
    select q.id,i.seq,i.data->>'method',i.data->>'route',(i.data->>'paidAt')::timestamp,
           (i.data->>'won')::int,(i.data->>'passengers')::int
    from fare.fare_requests q cross join lateral jsonb_array_elements(q.legs) with ordinality i(data,seq);
  commit;
 `);
  const summary = async (funded, on_hold) => {
    const actual = await rows(
      "select funded,on_hold from study.funding_summary where id=1",
    );
    assert.deepEqual(actual, [{ funded, on_hold }]);
    assert.deepEqual(
      actual,
      await rows(
        "select fare.funded(1) as funded,fare.part_hold(1) as on_hold",
      ),
    );
  };
  const reject = async (sql, code = "23514") => {
    await db.exec("begin");
    try {
      await assert.rejects(db.exec(sql + "; set constraints all immediate"), {
        code,
      });
    } finally {
      await db.exec("rollback");
    }
  };
  await summary(0, false);
  await reject("update study.fare_requests set amount=18001 where id=1");
  await reject("update study.request_items set won=1 where req=1 and seq=1");
  await reject("update study.request_items set seq=3 where req=1 and seq=2");
  await reject(
    "update study.request_items set passengers=null where req=1 and seq=2",
  );
  await reject("update study.request_items set method='기차' where req=2");
  await reject("delete from study.request_items where req=1");
  await reject(
    "insert into study.disputes(rid) values(gen_random_uuid())",
    "23503",
  );
  console.log(
    "금액 불일치, 순번, 택시 인원, 비용 유형, 상세 누락, 잘못된 신고 참조 차단",
  );
  // 은행을 호출하지 않고, 송금 표시 상태와 신고 상태에 따른 집계만 대조한다.
  const both = async (sql) => {
    for (const s of ["fare", "study"])
      await db.exec(sql.replaceAll("SCHEMA.", s + "."));
  };
  await both(
    "insert into SCHEMA.reservations(req,sponsor,portion) values (1,'a',5000)",
  );
  await reject(
    "insert into study.reservations(req,sponsor,portion) values (1,'b',1000)",
    "23505",
  );
  await reject(
    "insert into study.reservations(req,sponsor,portion) values (2,'a',1000)",
    "23505",
  );
  await both(
    "update SCHEMA.reservations set active=false,sent_at=now() where sponsor='a'",
  );
  await summary(5000, false);
  await both(
    "insert into SCHEMA.reservations(req,sponsor,portion,active,sent_at) values (1,'b',13000,false,now())",
  );
  await summary(18000, false);
  // 대조군은 의도적으로 두 상세 테이블을 직접 연결한다.
  assert.deepEqual(
    await rows(`select count(*)::int as n,sum(r.portion)::int as total
    from study.request_items i join study.reservations r using(req) where i.req=1`),
    [{ n: 4, total: 36000 }],
  );
  assert.deepEqual(
    await rows(
      "select item_total,funded from study.funding_summary where id=1",
    ),
    [{ item_total: 18000, funded: 18000 }],
  );
  console.log("직접 조인 4행 36,000원 → 신청별 집계 1행 18,000원");
  await both(
    "insert into SCHEMA.disputes(rid) select id from SCHEMA.reservations where sponsor='a'",
  );
  await summary(13000, true);
  await both("update SCHEMA.disputes set resolved='paid'");
  await summary(18000, false);
  console.log(
    "활성 예약 중복 차단 · 송금 집계 0 → 5000 → 18000 → 13000(보류) → 18000 일치",
  );
  await reject(
    "update study.fare_requests set details_removed_at=now() where id=1",
  );
  await db.exec(`begin;
   delete from study.request_items where req=1;
   update study.fare_requests set details_removed_at=now() where id=1;
   commit;`);
  await reject(
    "insert into study.request_items values(1,1,'기차','A-B',now(),18000,null)",
  );
  assert.deepEqual(
    await rows(
      "select amount,item_total,funded from study.funding_summary where id=1",
    ),
    [{ amount: 18000, item_total: null, funded: 18000 }],
  );
  console.log("상세 정리 후 총액·후원 집계 유지");
});
