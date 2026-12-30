import { test } from "node:test";
import assert from "node:assert/strict";
import { groupSignatures, demoLists } from "../tools/demo/guestbook.mjs";

test("한 계정의 같은 공개 정보만 합산하고 익명과 동명이인을 분리한다", () => {
  const profile = { name: "가상인", department: "예시학부", cohort: "10" };
  const signed = { ...profile, message: "응원해요!" };
  const groups = groupSignatures([
    { sponsor: "private-a", post: signed },
    { sponsor: "private-b", post: signed },
    { sponsor: "private-a", post: profile },
    { sponsor: "private-a", post: signed },
    { sponsor: "private-a", post: null },
    { sponsor: "private-a", post: { message: "익명 메시지" } },
    { sponsor: "private-b", post: null },
    {
      sponsor: "private-a",
      post: { department: profile.department, cohort: profile.cohort },
    },
    { post: null },
    { post: null },
  ]);
  assert.deepEqual(
    groups.map((g) => g.count),
    [3, 1, 2, 1, 1, 1, 1],
  );
  assert.deepEqual(groups[0].messages, ["응원해요!", "응원해요!"]);
  assert.deepEqual(groups[2], { messages: ["익명 메시지"], count: 2 });
  assert.equal(groups[4].name, undefined);
  assert.doesNotMatch(JSON.stringify(groups), /private-/);
});
test("일반 후원과 분할 후원은 송금별로 집계하고 공개 목록을 유지한다", async () => {
  const post = {
    name: "가상인",
    department: "학부",
    cohort: "12",
    message: "안녕하세요",
  };
  const second = { ...post, message: "잘 다녀오세요" };
  const completed = [
    { id: 100, sponsors: [second, null] },
    { id: 99, sponsorPost: post },
  ];
  const rows = [
    { req: 99, sponsor: "a", post },
    { req: 100, sponsor: "a", post: second },
    { req: 100, sponsor: "b", post: null },
  ];
  const result = await demoLists(
    { query: async () => ({ rows }) },
    { completed },
  );
  assert.deepEqual(result.completed, completed);
  assert.deepEqual(
    result.guestbook.map((g) => g.count),
    [2, 1],
  );
  assert.deepEqual(result.guestbook[0].messages, [
    post.message,
    second.message,
  ]);
});

test("운영 방명록은 계정과 공개 범위별로 분리하고 익명 전환·신고 상태를 반영한다", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { readFileSync } = await import("node:fs");
  const { setup } = await import("../tools/demo/server.mjs");
  const db = new PGlite();
  try {
    await db.exec(setup);
    for (const file of [
      "041_shared_funding",
      "043_admin_transfer_status",
      "044_admin_receive",
      "045_guestbook",
    ])
      await db.exec(
        readFileSync("supabase/migrations/202612240" + file + ".sql", "utf8"),
      );
    const get = async () =>
      (
        await db.query(
          "select public.fare_guard(null,null,'summary','{}',true) as result",
        )
      ).rows[0].result.publicLists;
    await db.exec(`
      insert into fare.reservations(req,sponsor,seen,sent_at,active,expires,posting,sponsor_identity,sponsor_consent_version,sponsor_consent_at)
      select i,case when i=3 then 'd2' else 'd1' end,now(),now(),false,now(),case when i<>5 then jsonb_build_object('message','글'||i) end,
      '{"name":"가상인","department":"학부","cohort":"12"}','sponsor-v1',case when i<4 or i=6 then now() end
      from generate_series(1,6) i;
      update fare.fare_requests set reported=true where id=6;
    `);
    const info = { name: "가상인", department: "학부", cohort: "12" };
    assert.deepEqual((await get()).guestbook, [
      { ...info, count: 2, messages: ["글1", "글2"] },
      { ...info, count: 1, messages: ["글3"] },
      { count: 2, messages: ["글4"] },
    ]);
    await db.exec(
      "update fare.reservations set sponsor_identity=null,sponsor_consent_at=null where req=1",
    );
    assert.deepEqual((await get()).guestbook, [
      { count: 3, messages: ["글1", "글4"] },
      { ...info, count: 1, messages: ["글2"] },
      { ...info, count: 1, messages: ["글3"] },
    ]);
    await db.exec("update fare.events set starts=now()+interval '1 hour'");
    assert.equal(await get(), undefined);
  } finally {
    await db.close();
  }
});
