import { PGlite } from "@electric-sql/pglite";
import { setup } from "../tools/demo/server.mjs";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { real, testPool } from "./postgres.mjs";
const db = real ? testPool() : new PGlite();
before(async () => {
  if (real) await db.query(setup);
  else await db.exec(setup);
});
after(async () => {
  if (real) await db.end();
  else await db.close();
});
const publication = {
  publication: "direct-v2",
  accountConsent: "matched-account-v1",
  disputeConsent: "dispute-account-v2",
  disputeCipher: "synthetic-copy",
  department: "경영학부",
  cohort: "26",
};
const acceptance = { termsAccepted: true, termsVersion: "refund-v1" };
const uuid = () => crypto.randomUUID();
async function call(who, op, b = {}, extra = who === "op" || !who) {
  return (
    await db.query("select public.fare_guard($1,$2,$3,$4,$5) as d", [
      who,
      who,
      op,
      JSON.stringify({ key: uuid(), ...b }),
      extra,
    ])
  ).rows[0].d;
}
async function file(who) {
  const obj = uuid();
  await call(who, "batch", { items: [{ obj, size: 500000 }] });
  return obj;
}
const summary = () => call(null, "summary");
const disputeFor = async (id) =>
  (await call("op", "me", { disputeContacts: true })).queue.find(
    (q) => q.id === id,
  )?.details.dispute;
async function review(kind, approve = true) {
  const q = (await call("op", "me")).queue.find((x) => x.kind === kind);
  await call("op", "review", {
    ...q,
    approve,
    check_member: "unique",
    reason: approve ? null : "선명한 사진 필요",
  });
  return q;
}
test("RLS, RPC 차단, 미승인·가짜 관리자 차단", async () => {
  const { rows } = await db.query(
    "select has_function_privilege('anon','public.fare_guard(text,text,text,jsonb,boolean)','execute') as rpc, bool_and(relrowsecurity) as rls from pg_class where relnamespace='fare'::regnamespace and relkind='r'",
  );
  assert.equal(rows[0].rpc, false);
  assert.equal(rows[0].rls, true);
  await assert.rejects(call("op", "me", {}, false));
  assert.equal((await call("d3", "offers")).verification, "NOT_REQUIRED");
  await assert.rejects(file("d3"), /403/);
  await assert.rejects(call("s2", "offers"), /403/);
  await assert.rejects(call("unknown", "offers"), /403/);
  await assert.rejects(call("s1", "pause", { intake: false }, true));
  await assert.rejects(call("d1", "file", { obj: uuid() }));
});
test("카풀 목록은 공개, 링크는 회원 전용이며 글쓴이만 마감하고 운영자는 삭제 가능", async () => {
  const departure = new Date(Date.now() + (9 + 2) * 3600000)
    .toISOString()
    .slice(0, 16);
  const post = {
    kind: "driver",
    origin: "천안역",
    destination: "세종캠퍼스",
    seats: 3,
    departure,
    chat: "https://open.kakao.com/o/KuRide",
    note: "역 앞에서 만나요.",
  };
  const list = async (who) => (await call(who, "carpools")).posts;
  await assert.rejects(list("guest"), /403/);
  await assert.rejects(call("op", "carpools", {}, false), /403/);
  await assert.rejects(call("op", "carpoolCreate", post), /403/);
  for (const invalid of [
    { chat: "https://open.kakao.com.evil.test/o/foo" },
    { chat: "javascript:alert(1)" },
    { chat: "https://open.kakao.com/o/link?next=bad" },
    { departure: "2000-01-01T10:00" },
    { departure: "2026-02-30T12:15" },
    { seats: 0 },
    { note: "010-0000-0000" },
    { note: "open.Kakao.com/o/KuRide" },
    { origin: "open.kakao.com/o/test" },
    { origin: post.destination },
  ])
    await assert.rejects(
      call("s2", "carpoolCreate", { ...post, ...invalid }),
      /422/,
    );
  await call("s2", "carpoolCreate", post);
  const [other] = await list("d3");
  assert.equal(other.mine, false);
  assert.equal(other.chat, post.chat);
  assert.equal(Date.parse(other.departure), Date.parse(departure + "+09:00"));
  assert.equal(other.owner, undefined);
  assert.equal((await list("s2"))[0].mine, true);
  const id = other.id;
  const publicPosts = async () => (await summary()).publicCarpools;
  const { mine, closed, chat, ...safe } = other;
  assert.deepEqual(await publicPosts(), [safe]);
  await db.query("begin");
  try {
    await db.query("update fare.events set starts=now()+interval '1 day'");
    assert.equal((await summary()).publicLists, undefined);
    assert.deepEqual(await publicPosts(), [safe]);
    await db.query("update fare.carpools set public_note=false");
    assert.deepEqual(await publicPosts(), [{ ...safe, note: "" }]);
    assert.equal((await list("d3"))[0].note, post.note);
  } finally {
    await db.query("rollback");
  }
  await assert.rejects(call("d3", "carpoolDelete", { id }), /409/);
  await assert.rejects(call("d3", "carpoolClose", { id, closed: true }), /409/);
  await call("s2", "carpoolClose", { id, closed: true });
  assert.deepEqual(await list("d3"), []);
  assert.deepEqual(await publicPosts(), []);
  assert.equal((await list("s2"))[0].chat, null);
  await call("s2", "carpoolClose", { id, closed: false });
  assert.equal((await list("d1"))[0].chat, post.chat);
  assert.deepEqual(await publicPosts(), [safe]);
  await call("s2", "carpoolDelete", { id });
  await call("d3", "carpoolCreate", { ...post, kind: "rider" });
  await call("op", "carpoolDelete", { id: (await list("s1"))[0].id });
  assert.deepEqual(await list("s1"), []);
  assert.deepEqual(await publicPosts(), []);
  await call("d1", "carpoolCreate", post);
  await db.query(
    "update fare.carpools set departure=now()-interval '1 minute'",
  );
  assert.deepEqual(await list("s1"), []);
  assert.deepEqual(await publicPosts(), []);
  await call(null, "clean");
  assert.equal(
    (await db.query("select count(*)::int as n from fare.carpools")).rows[0].n,
    0,
  );
});

test("공개 참여 수는 재학생 인증과 졸업생 가입으로 집계", async () => {
  const counts = { students: 99, alumni: 3 };
  for (const data of [
    await summary(),
    await call("s1", "me"),
    await call("d1", "me"),
  ]) {
    assert.deepEqual(data.verifiedCounts, counts);
    assert.equal(data.stats, undefined);
  }
});
test("홈 목록은 개시 후에만 매칭 대기와 수령 확인 건의 공개 항목을 제공", async () => {
  const data = await summary();
  const { waiting, completed } = data.publicLists;
  assert.equal(waiting.length, data.waiting);
  assert.equal(completed.length, data.count);
  assert.equal(
    completed.reduce((sum, row) => sum + row.amount, 0),
    data.total,
  );
  assert.deepEqual(waiting[0], {
    id: 96,
    studentPost: {
      department: "경영학부",
      cohort: "26",
      message: "총회에 함께할 수 있어 기쁩니다. 감사합니다!",
    },
    direction: "귀가",
    methods: "버스",
    amount: 8000,
  });
  assert.equal(completed[0].id, 84);
  for (const row of [...waiting, ...completed]) {
    const { studentPost, sponsorPost, ...rest } = row;
    assert.deepEqual(Object.keys(rest).sort(), [
      "amount",
      "direction",
      "id",
      "methods",
    ]);
    assert.match(row.methods, /^(버스|기차|지하철|택시)$/);
  }
  assert.equal((await call("s1", "me")).publicLists, undefined);
  try {
    await db.query("update fare.events set starts=now()+interval '1 hour'");
    assert.equal((await summary()).publicLists, undefined);
  } finally {
    await db.query("update fare.events set starts=now()-interval '1 day'");
  }
});
test("보완, 원본 차단, 삭제 실패와 재시도, 별도 현장 접수 차단", async () => {
  const submit = async () =>
    call("s2", "verify", {
      files: [await file("s2")],
      details: { name: "테스트" },
      member: "unique",
    });
  await submit();
  assert.equal((await summary()).verifiedCounts.students, 99);
  const q = await review("verify", false);
  assert.equal((await summary()).verifiedCounts.students, 99);
  assert.equal((await call("s2", "me")).verification, "NEEDS_CHANGES");
  const obj = q.files[0];
  await assert.rejects(call("op", "file", { obj }));
  assert((await call(null, "clean")).includes(obj));
  await call(null, "deleted", { obj, ok: false });
  assert.equal((await call("op", "me")).failed, 1);
  await db.query("update fare.deletion_jobs set due=now()");
  await call(null, "deleted", { obj, ok: true });
  await submit();
  await review("verify");
  await assert.rejects(call("s2", "attendance", { files: [await file("s2")] }));
  assert.deepEqual((await summary()).verifiedCounts, {
    students: 100,
    alumni: 3,
  });
});
test("신청 마감 미지정 시 후원 종료 전까지 수동 접수 가능", async () => {
  await db.query("update fare.events set closes=null");
  const status = await summary();
  assert.equal(status.closes, null);
  assert.equal(status.intake, true);
  assert.equal(status.registration, true);
  assert.equal((await call("op", "me")).role, "admin");
});
test("서버 금액 계산, 순서 무관, 같은 방향 추가 접수, 멱등성", async () => {
  const request = async (direction, won, key = uuid()) =>
    call("s1", "request", {
      ...acceptance,
      direction,
      ...publication,
      key,
      cipher: "fake",
      legs: won.map((won) => ({
        route: "서울 → 세종",
        method: "기차",
        paidAt: "2026-12-23T20:00",
        won,
      })),
      files: [
        await file("s1"),
        ...(await Promise.all(won.map(() => file("s1")))),
      ],
    });
  const k = uuid();
  for (const v of [-1, 0, 0.5, "1200"])
    await assert.rejects(request("귀가", [v]));
  await request("귀가", [210000, 6000], k);
  await request("귀가", [210000, 6000], k);
  await request("귀가", [100]);
  await request("오는 길", [13800, 1500]);
  assert.deepEqual(
    (await call("s1", "me")).rows.map((x) => x.amount),
    [15300, 100, 216000],
  );
});
const identity = { department: "경영학부", cohort: "09", name: "홍길동" };
const optIn = { publication: "sponsor-v1", ...identity };
async function cleared(rid) {
  const record = (
    await db.query(
      "select posting,sponsor_identity,sponsor_consent_at,sponsor_consent_version,sponsor_saved_at from fare.reservations where id=$1",
      [rid],
    )
  ).rows[0];
  assert(Object.values(record).every((value) => value === null));
}
test("동시 예약 · 신청과 동문 각각 하나, 동의 철회 및 만료", async () => {
  const race = async (jobs) =>
    assert.equal(
      (await Promise.allSettled(jobs)).filter((x) => x.status === "fulfilled")
        .length,
      1,
    );
  await race(
    ["d1", "d2"].map((x) => call(x, "reserve", { ...acceptance, id: 85 })),
  );
  const first = (
    await db.query("select sponsor,id from fare.reservations where active")
  ).rows[0];
  const b = { id: 85, rid: first.id };
  const checkOffer = async (id, state) => {
    const offers = await call("d3", "offers", { id });
    assert.deepEqual(offers.offerAvailability, { id, state });
    assert.equal(
      offers.rows.some((r) => r.id === id),
      state === "OPEN",
    );
  };
  await checkOffer(85, "IN_PROGRESS");
  await checkOffer(84, "COMPLETED");
  await checkOffer(9999, "UNAVAILABLE");
  assert.equal((await call("d3", "offers")).offerAvailability, undefined);
  assert.equal(
    (await call("d3", "me", { id: 85 })).offerAvailability,
    undefined,
  );
  await assert.rejects(call("s1", "offers", { id: 85 }), /403/);
  await assert.rejects(call(first.sponsor, "reveal", b));
  await call(first.sponsor, "sponsorPost", {
    ...b,
    ...optIn,
    message: "응원합니다",
  });
  await call("test85", "consent", b);
  await call("test85", "cancel", b);
  await checkOffer(85, "OPEN");
  await cleared(b.rid);
  await assert.rejects(
    call(first.sponsor, "sponsorPost", { ...b, ...optIn }),
    /409/,
  );
  await assert.rejects(call(first.sponsor, "reveal", b));
  await race(
    [85, 86].map((id) => call("d1", "reserve", { ...acceptance, id })),
  );
  const second = (await call("d1", "me")).rows[0];
  await call("test" + second.id, "consent", second);
  assert(!second.sponsorIdentity);
  await call("d1", "sponsorPost", { ...second, ...optIn });
  await db.query("update fare.reservations set expires=now() where active");
  await assert.rejects(call("d1", "reveal", second));
  await assert.rejects(
    call("d1", "sponsorPost", { ...second, ...optIn }),
    /409/,
  );
  await call(null, "expire");
  await cleared(second.rid);
  assert.equal((await call("d1", "me")).rows.length, 0);
});
test("열람 후 잠금, 타인 차단, 송금 미집계, 수령 1회", async () => {
  const start = await summary();
  await call("d1", "reserve", { ...acceptance, id: 87 });
  const row = (await call("d1", "me")).rows[0];
  assert(!(await summary()).publicLists.waiting.some((x) => x.id === 87));
  const post = { id: 87, rid: row.rid, message: "응원합니다!" };
  await assert.rejects(call("d2", "reserve", { id: 87 }), /409/);
  await assert.rejects(call("d2", "sponsorPost", { ...post, ...optIn }), /409/);
  await assert.rejects(
    call("test87", "sponsorPost", { ...post, ...optIn }),
    /403/,
  );
  for (const bad of [
    identity,
    { ...optIn, cohort: "2023999999" },
    { ...optIn, name: "01012345678" },
    { ...optIn, department: "" },
    { ...optIn, publication: "direct-v2" },
  ])
    await assert.rejects(call("d1", "sponsorPost", { ...post, ...bad }), /422/);
  await call("d1", "sponsorPost", post);
  assert.equal((await call("d1", "me")).rows[0].sponsorIdentity, null);
  await call("d1", "sponsorPost", { ...post, ...optIn, name: undefined });
  assert.deepEqual((await call("d1", "me")).rows[0].sponsorIdentity, {
    department: identity.department,
    cohort: "09",
  });
  await call("d1", "sponsorPost", { ...post, ...optIn });
  const own = (await call("d1", "me")).rows[0];
  assert.deepEqual(own.sponsorIdentity, identity);
  assert.equal(own.expires, row.expires);
  assert(own.sponsorSavedAt);
  const student = (await call("test87", "me")).rows[0];
  assert.deepEqual(student.sponsorPost, { message: post.message });
  assert(!student.sponsorIdentity);
  assert(!JSON.stringify(await summary()).includes(identity.name));
  await assert.rejects(call("d1", "reveal", row));
  await call("test87", "consent", row);
  await assert.rejects(call("d2", "reveal", row));
  assert((await call("d1", "reveal", row)).cipher);
  await db.query("update fare.reservations set expires=now() where active");
  await call(null, "expire");
  await assert.rejects(call("d2", "reserve", { ...acceptance, id: 87 }));
  await call("d1", "sent", row);
  await assert.rejects(call("d1", "reveal", row));
  assert.equal((await summary()).total, start.total);
  assert(!(await summary()).publicLists.completed.some((x) => x.id === 87));
  await call("test87", "dispute", row);
  const legacy = await disputeFor(87);
  assert.deepEqual(legacy.identity, identity);
  assert.equal(legacy.reportedBy, "student");
  assert(legacy.sentAt && legacy.reportedAt);
  await assert.rejects(call("d2", "reserve", { ...acceptance, id: 87 }));
  const key = uuid();
  await call("test87", "receive", { ...row, key });
  assert.equal(await disputeFor(87), undefined);
  await call("test87", "receive", { ...row, key });
  assert.equal((await summary()).total, start.total + row.amount);
  const publicPost = async () =>
    (await summary()).publicLists.completed.find((x) => x.id === 87)
      .sponsorPost;
  assert.deepEqual(await publicPost(), { ...identity, message: post.message });
  await assert.rejects(call("d1", "sponsorPost", post), /409/);
  await assert.rejects(call("d2", "withdrawSponsor", row), /409/);
  await call("d1", "withdrawSponsor", row);
  assert.deepEqual(await publicPost(), { message: post.message });
  assert(!(await call("d1", "me")).rows[0].sponsorIdentity);
  assert.equal(
    (await summary()).publicLists.completed.filter((x) => x.id === 87).length,
    1,
  );
  assert.equal(
    (await db.query("select * from fare.payout_accounts where req=87")).rows
      .length,
    0,
  );
});

test("사전 동의는 해당 신청에만 적용, 즉시 완료·감사 인사·미입금 신고와 재신청", async () => {
  const start = await summary();
  const find = async (who, id) =>
    (await call(who, "me")).rows.find((r) => r.id === id);
  const displayed = async (id) =>
    (await summary()).publicLists.completed.find((r) => r.id === id);
  await db.query(
    "update fare.refund_acceptances set account_consent='matched-account-v1' where req in (95,96)",
  );
  await db.query("update fare.fare_requests set posting=$1 where id=95", [
    JSON.stringify({ department: "경제통계학부", cohort: "24" }),
  ]);
  for (const id of [96, 95]) {
    const owner = "test" + id;
    await call("d3", "reserve", { id });
    const row = await find("d3", id);
    assert(row.consent && row.active && row.directTransfer);
    const b = { id, rid: row.rid };
    await assert.rejects(call("d2", "reveal", b));
    await assert.rejects(call("d3", "sent", b));
    await assert.rejects(call(owner, "thank", { ...b, message: "이른 감사" }));
    assert((await call("d3", "reveal", b)).cipher);
    await assert.rejects(call(owner, "receive", b));
    await assert.rejects(call("d3", "cancel", b));
    await assert.rejects(call(owner, "sent", b));
    const key = uuid();
    await call("d3", "sent", { ...b, key });
    await call("d3", "sent", { ...b, key });
    await assert.rejects(call("d3", "sent", b));
    await assert.rejects(call("d3", "reveal", b));
    assert(!(await find("d3", id)).active);
    assert.equal((await find(owner, id)).status, "RECEIVED");
    assert.equal((await summary()).total, start.total + row.amount);
    assert.equal(
      (await db.query("select * from fare.payout_accounts where req=$1", [id]))
        .rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select * from fare.evidence where req=$1 and not blocked",
          [id],
        )
      ).rows.length,
      0,
    );
    assert(!(await displayed(id)).thanks);
    const thanks = { ...b, message: "덕분에 무사히 도착했습니다." };
    await assert.rejects(call("d3", "thank", thanks));
    await assert.rejects(call(owner, "thank", { ...thanks, rid: uuid() }));
    await assert.rejects(
      call(owner, "thank", { ...b, message: "010-1111-2222" }),
    );
    await call(owner, "thank", thanks);
    assert.equal((await find("d3", id)).thanks, thanks.message);
    assert.equal((await displayed(id)).thanks, thanks.message);
    await call(owner, "thank", { ...b, message: "" });
    assert(!(await displayed(id)).thanks);
    await call(owner, "thank", thanks);
    await call("d3", "reserve", { id: 94 });
    const other = await find("d3", 94);
    assert(!other.consent);
    await assert.rejects(call("d2", "dispute", b));
    await call(owner, "dispute", b);
    const incident = await disputeFor(id);
    assert.equal(incident.reportedBy, "student");
    assert.equal(incident.identity, null);
    assert.deepEqual(incident.contactRef, { uid: "d3", key: "d3" });
    assert(Date.parse(incident.sentAt) <= Date.parse(incident.reportedAt));
    for (const who of [owner, "d2", "d3"]) {
      assert(
        !JSON.stringify(
          await call(who, "me", { disputeContacts: true }),
        ).includes("contactRef"),
      );
    }
    assert(!JSON.stringify(await summary()).includes("contactRef"));
    assert(!JSON.stringify(await call("op", "me")).includes("contactRef"));
    assert.equal((await summary()).total, start.total);
    assert(!(await displayed(id)));
    assert.equal((await find(owner, id)).status, "DISPUTED");
    assert.equal(
      (await call("op", "me")).queue.find((q) => q.id === id).details.rid,
      b.rid,
    );
    await assert.rejects(call("d2", "reserve", { id }));
    await assert.rejects(call(owner, "thank", thanks));
    assert((await find("d3", 94)).active);
    await call("d3", "cancel", other);
    if (id === 96) {
      await assert.rejects(call("op", "unpaid", b));
      await call("op", "unpaid", { ...b, both: true });
      assert.equal((await find(owner, id)).status, "NEEDS_CHANGES");
      await assert.rejects(call("d2", "reserve", { id }));
      await cleared(b.rid);
    } else {
      await call(owner, "receive", b);
      assert.equal((await summary()).total, start.total + row.amount);
      await call(owner, "thank", thanks);
      assert.equal((await displayed(id)).thanks, thanks.message);
    }
  }
});

const quota = async (metric) =>
  (await call("op", "me", { ownerUid: "op" })).quota.find(
    (q) => q.metric === metric,
  );
const batch = (...sizes) =>
  call("s2", "batch", { items: sizes.map((size) => ({ size, obj: uuid() })) });
const resume = (q, ceiling = q.next) =>
  call("op", "approveQuota", { ownerUid: "op", lockId: q.lockId, ceiling });
test("마지막 쓰기 1회 동시 요청, 영구 잠금과 소유자 승인", async () => {
  await db.query("update fare.r2_daily set writes=799999");
  const jobs = await Promise.all([batch(100), batch(100)]);
  assert.equal(jobs.filter((x) => x.admitted).length, 1);
  assert.equal(jobs.filter((x) => x.blocked).length, 1);
  const q = await quota("writes");
  assert.equal(q.used, 800000);
  assert(q.lockId);
  assert.equal(q.next, 85);
  assert.equal((await summary()).quotaLocked, true);
  assert.equal((await summary()).quota, undefined);
  const b = { lockId: q.lockId, ceiling: 85 };
  await assert.rejects(call("op", "approveQuota", b));
  await assert.rejects(
    call("op", "approveQuota", { ...b, ownerUid: "op" }, false),
  );
  await assert.rejects(
    call("s1", "approveQuota", { ...b, ownerUid: "s1" }, true),
  );
  await assert.rejects(resume(q, 95));
  await call("op", "pause", { intake: true });
  assert((await batch(150)).blocked);
  await resume(q);
  await assert.rejects(resume(q));
  assert((await batch(100)).admitted);
  assert.equal((await quota("writes")).used, 800001);
  await db.query("update fare.r2_daily set writes=0");
  assert.equal((await quota("writes")).ceiling, 80);
});
test("여러 파일 선차감, 용량 초과 요청 전체 거절, 삭제 후에도 승인 필요", async () => {
  const start = await quota("bytes");
  await db.query("update fare.r2_limits set reserved=$1 where metric='bytes'", [
    8000000000 - start.used - 500,
  ]);
  assert((await batch(300, 300)).blocked);
  assert.equal((await quota("bytes")).used, 7999999500);
  await db.query("update fare.r2_limits set reserved=0 where metric='bytes'");
  const q = await quota("bytes");
  assert(q.lockId);
  assert((await batch(1)).blocked);
  assert.equal(q.next, 80);
  await resume(q);
  assert((await batch(10)).admitted);
});
test("80% 직전 묶음 차단 후 승인하면 재시도 허용", async () => {
  const start = await quota("bytes");
  await db.query("update fare.r2_limits set reserved=$1 where metric='bytes'", [
    8000000000 - start.used - 500,
  ]);
  assert((await batch(300, 300)).blocked);
  await resume(await quota("bytes"));
  assert.equal((await quota("bytes")).ceiling, 85);
  assert((await batch(300, 300)).admitted);
  assert.equal((await quota("bytes")).used, 8000000100);
  await db.query("update fare.r2_limits set reserved=0 where metric='bytes'");
  assert.equal((await quota("bytes")).ceiling, 80);
});
test("읽기 80%, 보존 기간 경과와 무료 삭제, 계좌 및 신고 유지", async () => {
  await call("student-quota", "join", { role: "student" });
  const obj = await file("student-quota");
  await call("student-quota", "verify", {
    files: [obj],
    member: "quota-id",
    details: { name: "테스트" },
  });
  const temp = await file("s2");
  await db.query("update fare.r2_daily set reads=7999999");
  assert.equal(await call("op", "file", { obj }), obj);
  assert((await call("op", "file", { obj })).blocked);
  assert((await batch(100)).blocked);
  const beforeBytes = (await quota("bytes")).used;
  await db.query("update fare.deletion_jobs set due=now() where obj=$1", [
    temp,
  ]);
  await call(null, "deleted", { obj: temp, ok: false });
  assert.equal((await quota("bytes")).used, beforeBytes);
  await call(null, "retry");
  await call(null, "deleted", { obj: temp, ok: true });
  assert.equal((await quota("bytes")).used, beforeBytes - 500000);
  await call("d1", "reserve", { ...acceptance, id: 91 });
  const r = (await call("d1", "me")).rows.find((x) => x.id === 91);
  await call("test91", "consent", r);
  await call("d1", "reveal", r);
  await call("d1", "sponsorPost", { ...r, ...optIn });
  await call("test91", "dispute", r);
  await call("test91", "receive", r);
  await db.query("update fare.r2_daily set day=day-32");
  const q = await quota("reads");
  assert.equal(q.used, 0);
  assert(q.lockId);
  await resume(q);
  assert.equal(await call("op", "file", { obj }), obj);
});
test("95% 이상 해제 거절 및 RPC 접근 제한", async () => {
  await db.query(
    "update fare.r2_limits set ceiling=95,reserved=950000 where metric='writes'",
  );
  const q = await quota("writes");
  assert(q.lockId);
  await assert.rejects(resume(q));
  await db.query("update fare.r2_limits set reserved=0 where metric='writes'");
  await resume(await quota("writes"));
  const { rows } = await db.query(
    "select has_function_privilege('service_role','public.fare_api(text,text,text,jsonb,boolean)','execute') as old, has_function_privilege('service_role','public.fare_guard(text,text,text,jsonb,boolean)','execute') as guard",
  );
  assert.deepEqual(rows[0], { old: false, guard: true });
});
test("중지 스위치, 신고 해제, 최종 파기와 고아 파일", async () => {
  await call("op", "pause", { intake: false, booking: false });
  await assert.rejects(call("d1", "reserve", { ...acceptance, id: 90 }));
  await assert.rejects(file("s1"));
  await call("op", "pause", { intake: true, booking: true, sharing: false });
  await call("d1", "reserve", { ...acceptance, id: 90 });
  const r = (await call("d1", "me")).rows.find((x) => x.id === 90);
  await call("test90", "consent", r);
  await assert.rejects(call("d1", "reveal", r));
  await call("op", "pause", { sharing: true });
  await call("d1", "reveal", r);
  await call("d1", "sponsorPost", { ...r, ...optIn });
  await call("op", "dispute", r);
  const opened = await disputeFor(90);
  assert.equal(opened.reportedBy, "admin");
  assert.equal(opened.sentAt, null);
  await assert.rejects(call("op", "unpaid", r));
  await call("op", "unpaid", { ...r, both: true });
  assert.equal(await disputeFor(90), undefined);
  await cleared(r.rid);
  await call("d2", "reserve", { ...acceptance, id: 90 });
  await assert.rejects(call("d1", "reveal", r));
  const orphan = await file("s1");
  // The cleanup worker reads 25 jobs at a time. Make this orphan the oldest.
  await db.query(
    "update fare.deletion_jobs set due=now()-interval '1 day' where obj=$1",
    [orphan],
  );
  assert((await call(null, "clean")).includes(orphan));
  const saved = (
    await db.query(
      "select id from fare.reservations where sponsor_consent_version='sponsor-v1' and sponsor_consent_at is not null and req=91",
    )
  ).rows[0];
  await db.query("update fare.events set purge=now()");
  await call(null, "clean");
  await cleared(saved.id);
  assert.equal(
    (
      await db.query(
        "select * from fare.fare_requests where thanks is not null",
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select * from fare.payout_accounts")).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select * from fare.evidence where not blocked")).rows
      .length,
    0,
  );
});

test("후원 마감 미정, 중복 자동 승인 방지, 마감과 7일 후 파기", async () => {
  const db2 = new PGlite();
  try {
    await db2.exec(setup);
    const rpc = async (who, op, b = {}) =>
      (
        await db2.query("select public.fare_guard($1,$2,$3,$4,$5) as x", [
          who,
          who,
          op,
          JSON.stringify({ ...b, key: uuid() }),
          !who || who === "op",
        ])
      ).rows[0].x;
    await db2.exec("update fare.events set deadline=null,closes=null");
    assert.equal((await rpc(null, "summary")).registration, true);
    const submit = async (who, member) => {
      const obj = uuid();
      await rpc(who, "batch", {
        items: [{ obj, size: 100, digest: "duplicate" }],
      });
      await rpc(who, "verify", {
        files: [obj],
        details: { name: "test" },
        member,
      });
      return (await rpc("op", "me")).queue.find((x) => x.kind === "verify");
    };
    const first = await submit("s2", "a");
    await assert.rejects(
      rpc("op", "review", {
        ...first,
        approve: true,
        reason: "AUTO_OCR_V2",
        check_member: "bad",
      }),
    );
    await rpc("op", "review", {
      ...first,
      approve: true,
      reason: "AUTO_OCR_V2",
      check_member: "a",
    });
    await rpc(null, "deleted", { obj: first.files[0], ok: true });
    await rpc("s3", "join", { role: "student" });
    const second = await submit("s3", "b");
    assert.equal(second.duplicate, true);
    await assert.rejects(
      rpc("op", "review", {
        ...second,
        approve: true,
        reason: "AUTO_OCR_V2",
        check_member: "b",
      }),
    );
    await db2.exec("update fare.events set deadline=now()");
    await rpc(null, "expire");
    const x = await rpc(null, "summary");
    assert.equal(x.registration, false);
    assert.equal(x.waiting, 0);
    assert.deepEqual(x.publicLists.waiting, []);
    assert.equal(x.publicLists.completed.length, 84);
    assert.equal(Date.parse(x.purge) - Date.parse(x.deadline), 7 * 86400000);
    assert.equal((await rpc("test85", "me")).rows[0].status, "UNMATCHED");
    await assert.rejects(rpc("op", "pause", { intake: true }));
    await db2.exec("update fare.events set purge=now()");
    await rpc(null, "clean");
    assert.equal(
      (await db2.query("select * from fare.seen_images")).rows.length,
      0,
    );
  } finally {
    await db2.close();
  }
});

test("API 경로에서 조건 없는 UPDATE와 DELETE 방지", async () => {
  const { rows } = await db.query(
    "select proname, prosrc from pg_proc where pronamespace='public'::regnamespace and proname in ('fare_api','fare_guard')",
  );
  assert.equal(rows.length, 2);
  for (const { proname, prosrc } of rows) {
    const writes = prosrc
      .replace(/--.*$/gm, "")
      .match(/\b(?:update\s+\w+\s+set|delete\s+from\s+\w+)\b[^;]*/gi);
    assert.ok(writes?.length);
    for (const sql of writes)
      assert.match(sql, /\bwhere\b/i, proname + " " + sql);
  }
});

test("관리자 전용 중복 제거 통계, 마감 30일 보존 및 계정 파기 재실행", async () => {
  const x = new PGlite();
  const rpc = async (who, op, b = {}, extra = who === "op" || !who) =>
    (
      await x.query("select public.fare_guard($1,$2,$3,$4,$5) as v", [
        who,
        who,
        op,
        JSON.stringify(b),
        extra,
      ])
    ).rows[0].v;
  try {
    await x.exec(setup);
    await x.exec(`
 update fare.events set starts=now()-interval '40 days', closes=null, deadline=now()-interval '29 days' where id=1;
 update fare.fare_requests set owner='test1',direction='귀가' where id=2;
 insert into fare.reservations(req,sponsor,expires,seen,active) values(1,'d1',now(),now(),false),(2,'d1',now(),now(),false);
 insert into fare.reservations(req,sponsor,expires,seen,active) values(1,'d2',now(),now(),false);
 insert into fare.disputes(rid,resolved) select id,'unpaid' from fare.reservations where sponsor='d2';
 insert into fare.audit_log(actor,k,action,target) values('op',gen_random_uuid(),'review','test1');
 `);
    assert.equal(await rpc("s1", "me").catch(() => null), null);
    await rpc(null, "expire");
    await rpc(null, "clean");
    assert.deepEqual(await rpc(null, "authPlan"), {});
    const admin = await rpc("op", "me");
    assert.equal(admin.stats.recipients, 83);
    assert.equal(admin.stats.donors, 1);
    assert.equal(admin.stats.completed, 84);
    assert.equal(admin.stats.unmatched, 14);
    assert.equal(admin.stats.average, Math.round(admin.stats.won / 83));
    assert.equal(admin.frozenAt, null);
    assert.equal((await rpc(null, "summary")).stats, undefined);
    assert.equal((await rpc(null, "summary")).publicLists, undefined);
    await assert.rejects(rpc("op", "me", {}, false));
    // Move the clock fixture past day 30 without changing the production trigger.
    await x.exec(
      "alter table fare.events disable trigger close_schedule; update fare.events set deadline=now()-interval '31 days',purge=now()-interval '24 days' where id=1; alter table fare.events enable trigger close_schedule",
    );
    const jobs = await rpc(null, "clean");
    const archived = await rpc("op", "me");
    assert(archived.frozenAt);
    assert.equal((await rpc(null, "summary")).publicLists, undefined);
    assert.deepEqual(archived.stats, admin.stats);
    assert.deepEqual((await rpc(null, "summary")).verifiedCounts, {
      students: admin.stats.students,
      alumni: admin.stats.alumni,
    });
    assert.deepEqual(await rpc(null, "authPlan"), { keep: ["op"] });
    assert.equal(
      (await x.query("select count(*)::int n from fare.profiles")).rows[0].n,
      1,
    );
    for (const table of [
      "verifications",
      "reservations",
      "consents",
      "refund_acceptances",
      "disputes",
      "audit_log",
      "fare_requests",
      "payout_accounts",
      "attendance",
      "notifications",
    ])
      assert.equal(
        (await x.query("select count(*)::int n from fare." + table)).rows[0].n,
        0,
      );
    assert.equal(
      (
        await x.query(
          "select count(*)::int n from fare.evidence where owner is not null",
        )
      ).rows[0].n,
      0,
    );
    for (const obj of jobs) await rpc(null, "deleted", { obj, ok: true });
    await rpc(null, "clean");
    await rpc(null, "authBegin", { count: 112 });
    await rpc(null, "authBegin", { count: 0 });
    await rpc(null, "authDone");
    assert.equal((await rpc("op", "me")).authUsers, 112);
    assert.deepEqual(await rpc(null, "authPlan"), {});
    assert.equal((await rpc(null, "summary")).total, admin.stats.won);
    assert.equal((await rpc("op", "me")).frozenAt, archived.frozenAt);
  } finally {
    await x.close();
  }
});
test("신청자 동의·즉시 게시, 증빙 권한, 신고, 예약 및 메시지 파기", async () => {
  const x = new PGlite();
  const rpc = async (who, op, b = {}) =>
    (
      await x.query("select public.fare_guard($1,$2,$3,$4,$5) as v", [
        who,
        who,
        op,
        JSON.stringify({ key: uuid(), ...b }),
        who === "op" || !who,
      ])
    ).rows[0].v;
  const records = async () =>
    (
      await x.query(
        "select * from fare.refund_acceptances where actor in ('s1','d1') order by accepted_at",
      )
    ).rows;
  try {
    await x.exec(setup);
    await x.exec("delete from fare.attendance where owner='s1'");
    const terms = (await rpc(null, "summary")).refundTerms;
    assert.equal(terms.version, acceptance.termsVersion);
    assert.match(terms.wording, /초과 수령액/);
    assert.equal(
      (
        await x.query(
          "select has_table_privilege('authenticated','fare.refund_acceptances','select') as can_read",
        )
      ).rows[0].can_read,
      false,
    );
    const file = async () => {
      const obj = uuid();
      await rpc("s1", "batch", { items: [{ obj, size: 5000 }] });
      return obj;
    };
    const request = {
      key: uuid(),
      direction: "오는 길",
      cipher: "fake",
      legs: [
        {
          method: "기차",
          route: "서울 → 세종",
          won: 12000,
          paidAt: "2026-12-23T20:00",
        },
      ],
      ...publication,
      message: "고맙습니다",
      files: [await file(), await file()],
    };
    const invalid = [
      {},
      { ...acceptance, termsAccepted: false },
      { ...acceptance, termsAccepted: "true" },
      { ...acceptance, termsVersion: "stale" },
      { ...acceptance, accountConsent: undefined },
      { ...acceptance, accountConsent: true },
      { ...acceptance, disputeConsent: undefined },
      { ...acceptance, disputeConsent: "dispute-account-v1" },
      { ...acceptance, disputeConsent: true },
      { ...acceptance, disputeCipher: "" },
      { ...acceptance, disputeCipher: undefined },
    ];
    for (const b of invalid)
      await assert.rejects(rpc("s1", "request", { ...request, ...b }), /422/);
    assert.equal((await records()).length, 0);
    await rpc("s1", "request", { ...request, ...acceptance });
    await rpc("s1", "request", { ...request, ...acceptance });
    assert.equal((await records()).length, 1);
    const { id } = (await rpc("s1", "me")).rows[0];
    assert.equal((await rpc("s1", "me")).rows[0].status, "OPEN");
    assert(!(await rpc("op", "me")).queue.some((x) => x.id === id));
    await assert.rejects(
      rpc("op", "review", {
        id,
        kind: "request",
        approve: true,
        usageChecked: true,
      }),
    );
    // Legacy consent stays restricted at the list, file and reservation endpoints.
    await setPublication("direct-v1");
    async function setPublication(version) {
      await x.query(
        "update fare.refund_acceptances set publication=$1 where req=$2",
        [version, id],
      );
    }
    assert(!(await rpc("d3", "offers")).rows.some((x) => x.id === id));
    await assert.rejects(rpc("d3", "proof", { id, slot: 0 }));
    await assert.rejects(rpc("d3", "reserve", { id }));
    assert.equal(await rpc("d1", "proof", { id, slot: 0 }), request.files[0]);
    await setPublication("direct-v2");
    assert.equal(await rpc("d3", "proof", { id, slot: 1 }), request.files[1]);
    await rpc("d3", "reserve", { id });
    const reserved = (await rpc("d3", "me")).rows.find((x) => x.id === id);
    await assert.rejects(rpc("d3", "proof", { id, slot: 1 }));
    assert.equal(reserved.directTransfer, true);
    await rpc("d3", "cancel", reserved);
    const posted = async () => (await rpc(null, "summary")).publicLists;
    const publicRow = (await posted()).waiting.find((x) => x.id === id);
    assert.deepEqual(publicRow.studentPost, {
      department: "경영학부",
      cohort: "26",
      message: "고맙습니다",
    });
    assert(!JSON.stringify(publicRow).includes("서울"));
    const offer = (await rpc("d1", "offers")).rows.find((x) => x.id === id);
    assert.equal(offer.proofCount, 2);
    assert.equal(offer.legs[0].route, "서울 → 세종");
    for (const actor of ["s1", "s2", "unknown", "op"])
      await assert.rejects(rpc(actor, "proof", { id, slot: 0 }));
    await assert.rejects(rpc("op", "file", { obj: request.files[0] }));
    assert.equal(await rpc("d1", "proof", { id, slot: 0 }), request.files[0]);
    assert.equal(await rpc("d1", "proof", { id, slot: 1 }), request.files[1]);
    await assert.rejects(rpc("d1", "proof", { id, slot: 2 }));
    await assert.rejects(
      rpc("d1", "report", { id, category: "other", detail: "x".repeat(71) }),
    );
    const report = { id, category: "route", detail: "구간 오류" };
    for (const actor of ["s1", "s2"])
      await assert.rejects(rpc(actor, "report", report));
    await assert.rejects(
      rpc("d1", "report", { id, category: "unrecognized" }),
      /422/,
    );
    await rpc("d3", "report", { id, category: "travel_date" });
    await assert.rejects(rpc("d3", "proof", { id, slot: 0 }));
    await assert.rejects(rpc("d2", "reserve", { id }));
    await assert.rejects(rpc("d2", "proof", { id, slot: 0 }));
    assert(!(await posted()).waiting.some((x) => x.id === id));
    assert(!(await rpc("d1", "offers")).rows.some((x) => x.id === id));
    const problem = async () => (await rpc("op", "me")).reports[0];
    assert.equal((await problem()).category, "travel_date");
    assert.equal((await problem()).detail, "");
    assert.equal(
      await rpc("op", "file", { obj: request.files[0] }),
      request.files[0],
    );
    const resolution = {
      id,
      reportId: (await problem()).reportId,
      resolution: "dismiss",
    };
    await assert.rejects(rpc("d1", "resolveReport", resolution));
    await rpc("op", "resolveReport", resolution);
    await assert.rejects(rpc("d3", "report", report));
    await rpc("d2", "report", report);
    assert.equal((await problem()).detail, report.detail);
    await assert.rejects(rpc("op", "resolveReport", resolution));
    await rpc("op", "resolveReport", {
      id,
      reportId: (await problem()).reportId,
      resolution: "remove",
    });
    assert.equal((await rpc("s1", "me")).rows[0].status, "NEEDS_CHANGES");
    await assert.rejects(
      rpc("s1", "request", {
        ...request,
        key: uuid(),
        ...acceptance,
        files: [await file()],
      }),
    );
    const retry = {
      ...request,
      id,
      created: (await rpc("s1", "me")).rows[0].revisionVersion,
      key: uuid(),
      files: [await file(), await file()],
      ...acceptance,
    };
    for (const invalid of [
      { cohort: "2026123456" },
      { message: "010-0000-0000" },
      { publication: null },
      { publication: "direct-v1" },
      { department: "" },
    ])
      await assert.rejects(rpc("s1", "request", { ...retry, ...invalid }));
    await rpc("s1", "request", retry);
    await rpc("d1", "reserve", { id, message: "응원합니다" });
    const row = (await rpc("d1", "me")).rows.find((x) => x.id === id);
    assert.equal(
      (await rpc("s1", "me")).rows[0].sponsorPost.message,
      "응원합니다",
    );
    await assert.rejects(rpc("d1", "proof", { id, slot: 0 }));
    await rpc("d1", "cancel", row);
    assert(!(await posted()).waiting.find((x) => x.id === id).sponsorPost);
    await rpc("d1", "reserve", { id, message: "안전하게 다녀오세요" });
    const next = (await rpc("d1", "me")).rows.find((x) => x.id === id);
    await rpc("d1", "sponsorPost", {
      id,
      rid: next.rid,
      message: "안전하게 다녀오세요",
      ...optIn,
    });
    assert(next.consent);
    await rpc("d1", "reveal", next);
    await rpc("d1", "sent", next);
    assert.equal(
      (await posted()).completed.find((x) => x.id === id).sponsorPost.message,
      "안전하게 다녀오세요",
    );
    await assert.rejects(rpc("d1", "proof", { id, slot: 0 }));
    const completed = (await posted()).completed.find((x) => x.id === id);
    assert.equal(completed.studentPost.message, "고맙습니다");
    for (const actor of ["d1", "d2", "test1"])
      await assert.rejects(rpc(actor, "report", report), /409/);
    assert.equal(await problem(), undefined);
    assert.deepEqual(
      (await posted()).completed.find((x) => x.id === id),
      completed,
    );
    assert.equal((await rpc("s1", "me")).rows[0].status, "RECEIVED");
    const logs = await records();
    assert.deepEqual(
      logs.map((h) => h.actor),
      ["s1", "s1"],
    );
    assert(
      logs.every(
        (h) =>
          h.req === id &&
          !h.rid &&
          h.version === terms.version &&
          h.publication === "direct-v2" &&
          h.account_consent === "matched-account-v1" &&
          h.amount === 12000 &&
          h.accepted_at,
      ),
    );
    await x.exec(
      "update fare.events set starts=now()-interval '40 days', closes=null, deadline=now()-interval '31 days' where id=1",
    );
    await rpc(null, "clean");
    assert.equal((await records()).length, 0);
    assert.equal(
      (await x.query("select * from fare.request_reports")).rows.length,
      0,
    );
  } finally {
    await x.close();
  }
});

test("본인 대기 신청만 취소, 증빙·계좌 차단, 재신청은 새 번호로 실비 전액 접수", async () => {
  const x = new PGlite();
  const rpc = async (who, op, b = {}) =>
    (
      await x.query("select public.fare_guard($1,$2,$3,$4,$5) as v", [
        who,
        who,
        op,
        JSON.stringify({ key: uuid(), ...b }),
        who === "op" || !who,
      ])
    ).rows[0].v;
  try {
    await x.exec(setup);
    const apply = async (direction, won) => {
      const files = [uuid(), uuid()];
      await rpc("s1", "batch", {
        items: files.map((obj) => ({ obj, size: 5000 })),
      });
      await rpc("s1", "request", {
        ...publication,
        ...acceptance,
        direction,
        cipher: "test",
        files,
        legs: [
          {
            route: "서울 → 세종",
            method: "기차",
            paidAt: "2026-12-23T20:00",
            won,
          },
        ],
      });
      return (await rpc("s1", "me")).rows.find(
        (row) => row.direction === direction,
      );
    };
    const before = await rpc(null, "summary");
    const applicants = (await rpc("op", "me")).stats.applicants;
    const first = await apply("오는 길", 190000);
    const id = first.id;
    const cancel = { id, kind: "request", created: first.cancelVersion };
    assert.ok(cancel.created);
    assert.equal(
      (await rpc("d3", "offers")).rows.find((r) => r.id === id).cancelVersion,
      null,
    );
    for (const who of ["d1", "op", "test1"])
      await assert.rejects(rpc(who, "cancel", cancel), /403/);
    for (const patch of [
      { created: null },
      { created: "stale" },
      { rid: uuid() },
    ]) {
      await assert.rejects(rpc("s1", "cancel", { ...cancel, ...patch }), /409/);
    }
    await rpc("d1", "reserve", { id });
    const booked = (await rpc("s1", "me")).rows[0];
    assert.equal(booked.cancelVersion, null);
    await assert.rejects(rpc("s1", "cancel", cancel), /409/);
    await rpc("d1", "cancel", { id, rid: booked.rid });
    assert.equal((await rpc(null, "summary")).waiting, before.waiting + 1);
    const key = uuid();
    assert.deepEqual(await rpc("s1", "cancel", { ...cancel, key }), {
      cancelled: true,
    });
    assert.deepEqual(await rpc("s1", "cancel", { ...cancel, key }), {
      repeat: true,
    });
    assert.equal((await rpc("op", "me")).stats.applicants, applicants);
    assert.deepEqual((await rpc("s1", "me")).rows, []);
    const after = await rpc(null, "summary");
    assert.equal(after.waiting, before.waiting);
    assert.equal(after.total, before.total);
    assert(!after.publicLists.waiting.some((row) => row.id === id));
    await assert.rejects(rpc("d1", "proof", { id, slot: 0 }), /409/);
    const state = (
      await x.query(
        `select status,posting,legs,
      exists(select from fare.payout_accounts where req=$1) as has_account,
      (select count(*)::int from fare.evidence join fare.deletion_jobs using(obj) where req=$1 and blocked) as queued
      from fare.fare_requests where id=$1`,
        [id],
      )
    ).rows[0];
    assert.deepEqual(state, {
      status: "CANCELLED",
      posting: null,
      legs: null,
      has_account: false,
      queued: 2,
    });
    assert.equal((await apply("귀가", 140000)).amount, 140000);
    const next = await apply("오는 길", 95000);
    assert.notEqual(next.id, id);
    assert.equal(next.amount, 95000);
    await assert.rejects(rpc("s1", "cancel", cancel), /409/);
    await assert.rejects(rpc("d1", "reserve", { id }), /409/);
    await rpc("d1", "report", { id: next.id, category: "route" });
    await assert.rejects(
      rpc("s1", "cancel", {
        ...cancel,
        id: next.id,
        created: next.cancelVersion,
      }),
      /409/,
    );
    assert.equal(
      (await rpc("s1", "me")).rows.find((r) => r.id === next.id).cancelVersion,
      null,
    );
  } finally {
    await x.close();
  }
});

test("자차는 운행일과 주유비로 즉시 게시하고 대기 중에만 주행 이력을 제공한다", async () => {
  const x = new PGlite();
  const rpc = async (who, op, b = {}) =>
    (
      await x.query("select public.fare_guard($1,$2,$3,$4,$5) as v", [
        who,
        who,
        op,
        JSON.stringify({ key: uuid(), ...b }),
        !who,
      ])
    ).rows[0].v;
  try {
    await x.exec(setup);
    const files = [uuid(), uuid()];
    await rpc("s1", "batch", {
      items: files.map((obj) => ({ obj, size: 5000 })),
    });
    const apply = (paidAt, attachments = files) =>
      rpc("s1", "request", {
        ...publication,
        ...acceptance,
        direction: "오는 길",
        cipher: "test",
        files: attachments,
        legs: [{ route: "서울 → 세종", method: "자차", paidAt, won: 17000 }],
      });
    for (const day of ["25", "29"])
      await assert.rejects(apply(`2026-12-${day}T00:00`), /422/);
    const date = "2026-12-26T00:00";
    await assert.rejects(apply(date, [files[0]]), /409/);
    await apply(date);
    const [row] = (await rpc("s1", "me")).rows;
    assert.equal(row.status, "OPEN");
    assert.equal(row.amount, 17000);
    const id = row.id;
    const listing = (await rpc(null, "summary")).publicLists.waiting.find(
      (r) => r.id === id,
    );
    assert.equal(listing.methods, "자차");
    assert.equal(listing.legs, undefined);
    await assert.rejects(rpc("s2", "proof", { id, slot: 1 }));
    assert.equal(await rpc("d3", "proof", { id, slot: 1 }), files[1]);
    await rpc("d3", "reserve", { id });
    await assert.rejects(rpc("d3", "proof", { id, slot: 1 }));
  } finally {
    await x.close();
  }
});

test("귀가 택시는 구간별 인원만 표시하고 금액과 공개 범위를 유지한다", async () => {
  const x = new PGlite();
  try {
    await x.exec(setup);
    const api = async (who, op, b = {}) =>
      (
        await x.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
          who,
          op,
          JSON.stringify({ key: uuid(), ...b }),
          !who,
        ])
      ).rows[0].d;
    const lists = async () => (await api(null, "summary")).publicLists;
    assert.equal(
      (await lists()).waiting.find((r) => r.id === 91).methods,
      "택시",
    );
    const files = [uuid(), uuid(), uuid(), uuid()];
    await api("s1", "batch", {
      items: files.map((obj) => ({ obj, size: 5000 })),
    });
    const taxi = {
      method: "택시",
      paidAt: "2026-12-26T00:00",
      route: "학교 → 역",
      won: 8000,
    };
    const bus = {
      ...taxi,
      method: "시내버스",
      route: "역 → 터미널",
      won: 1500,
    };
    const apply = (first) =>
      api("s1", "request", {
        ...publication,
        ...acceptance,
        direction: "귀가",
        cipher: "test",
        files,
        legs: [first, bus, { ...taxi, route: "터미널 → 집", passengers: 1 }],
      });
    for (const passengers of [undefined, null, 0, 1.5, "3", 100])
      await assert.rejects(apply({ ...taxi, passengers }), /422/);
    await assert.rejects(apply({ ...bus, passengers: 2 }), /422/);
    await apply({ ...taxi, passengers: 3 });
    const [mine] = (await api("s1", "me")).rows;
    const methods = "택시 3명 · 시내버스 · 택시 1명";
    assert.equal(mine.methods, methods);
    const offer = (await api("d1", "offers")).rows.find(
      (r) => r.id === mine.id,
    );
    assert.deepEqual(
      offer.legs.map((l) => l.passengers),
      [3, undefined, 1],
    );
    const check = (rows) => {
      const row = rows.find((r) => r.id === mine.id);
      assert.equal(row.methods, methods);
      assert.equal(row.amount, 17500);
      assert.equal(row.legs, undefined);
      assert(!JSON.stringify(row).includes(taxi.route));
    };
    check((await lists()).waiting);
    await api("d1", "reserve", { id: mine.id });
    const [reserved] = (await api("d1", "me")).rows;
    await api("d1", "reveal", reserved);
    await api("d1", "sent", reserved);
    check((await lists()).completed);
  } finally {
    await x.close();
  }
});

test("계좌 정정은 해당 매칭만 잠그고 교체된 계좌 재열람 후 한 번만 완료된다", async () => {
  const x = new PGlite();
  try {
    await x.exec(setup);
    await x.exec(
      "update fare.refund_acceptances set account_consent='matched-account-v1' where req=96",
    );
    const api = async (w, op, b = {}) =>
      (
        await x.query("select public.fare_guard($1,$1,$2,$3,false) as d", [
          w,
          op,
          JSON.stringify({ key: uuid(), ...b }),
        ])
      ).rows[0].d;
    const row = async (w) => (await api(w, "me")).rows.find((q) => q.id === 96);
    const initial = await row("test96");
    const edit = {
      id: 96,
      created: initial.cancelVersion,
      accountVersion: 0,
      accountConsent: "matched-account-v1",
      disputeConsent: "dispute-account-v2",
      disputeCipher: "synthetic-copy",
      cipher: "new1",
    };
    await assert.rejects(api("test95", "changeAccount", edit), /403/);
    await api("test96", "changeAccount", edit);
    await assert.rejects(api("test96", "changeAccount", edit), /409/);
    await api("d1", "reserve", { id: 96 });
    const { rid } = await row("d1");
    const ref = { id: 96, rid, accountVersion: 1 };
    const ask = { ...ref, reason: "number", unpaid: true };
    const change = { ...edit, ...ref, cipher: "new2" };
    await assert.rejects(api("test96", "changeAccount", change), /409/);
    assert.equal((await api("d1", "reveal", ref)).cipher, "new1");
    await assert.rejects(api("test96", "changeAccount", change), /409/);
    await assert.rejects(api("d2", "requestAccountFix", ask), /403/);
    await assert.rejects(
      api("d1", "requestAccountFix", { ...ask, unpaid: false }),
      /422/,
    );
    const mail = async (action, job = null) =>
      (
        await x.query("select public.fare_account_mail($1,$2) as d", [
          action,
          job,
        ])
      ).rows[0].d;
    assert.deepEqual(await mail("claim"), {});
    for (const role of ["anon", "authenticated", "service_role"]) {
      const allowed = (
        await x.query(
          "select has_function_privilege($1,'public.fare_account_mail(text,uuid)','execute') as allow",
          [role],
        )
      ).rows[0].allow;
      assert.equal(allowed, role === "service_role");
    }
    await api("d1", "requestAccountFix", ask);
    const notice = await mail("claim");
    assert.deepEqual(notice, {
      delivery: notice.delivery,
      uid: "test96",
      key: "test96",
    });
    assert.deepEqual(await mail("claim"), {});
    assert.deepEqual(await mail("check", notice.delivery), {
      delivery: notice.delivery,
    });
    await x.exec("update fare.account_mail set due=now()-interval '1 minute'");
    assert.deepEqual(await mail("claim"), notice);
    assert.equal((await row("test96")).fixReason, "number");
    assert.match((await api("test96", "me")).message, /수령 계좌/);
    assert(!(await api("d2", "offers")).rows.some((q) => q.id === 96));
    await api("d2", "reserve", { id: 95 });
    for (const op of ["reveal", "sent", "requestAccountFix"])
      await assert.rejects(api("d1", op, ask), /409/);
    await assert.rejects(api("test95", "changeAccount", change), /403/);
    await assert.rejects(
      api("test96", "changeAccount", { ...change, accountConsent: null }),
      /422/,
    );
    await api("test96", "changeAccount", change);
    assert.deepEqual(await mail("check", notice.delivery), {});
    assert.match((await api("d1", "me")).message, /수정/);
    const after = await row("d1");
    assert.equal(after.rid, rid);
    assert.equal(after.amount, initial.amount);
    assert.deepEqual(after.legs, initial.legs);
    assert.equal(after.revealKey, undefined);
    assert(after.corrected);
    await assert.rejects(api("d1", "sent", ref), /409/);
    await assert.rejects(api("d1", "requestAccountFix", ask), /409/);
    const first = await api("d1", "reveal", ref);
    assert.equal(first.cipher, "new2");
    assert(first.revealKey);
    await api("d1", "requestAccountFix", { ...ask, accountVersion: 2 });
    await mail("ack", notice.delivery);
    const nextNotice = await mail("claim");
    assert.ok(nextNotice.delivery && nextNotice.delivery !== notice.delivery);
    await mail("ack", nextNotice.delivery);
    assert.deepEqual(await mail("check", nextNotice.delivery), {});
    await api("test96", "changeAccount", {
      ...change,
      accountVersion: 2,
      cipher: "new3",
    });
    await assert.rejects(
      api("d1", "sent", { ...ref, revealKey: first.revealKey }),
      /409/,
    );
    const second = await api("d1", "reveal", ref);
    assert.equal(second.cipher, "new3");
    await api("d1", "sent", { ...ref, revealKey: second.revealKey });
    assert.equal((await row("test96")).status, "RECEIVED");
    assert.equal(
      (
        await x.query(
          "select count(*)::int n from fare.payout_accounts where req=96",
        )
      ).rows[0].n,
      0,
    );
    await assert.rejects(
      api("d1", "requestAccountFix", { ...ask, accountVersion: 3 }),
    );
    await assert.rejects(api("test96", "changeAccount", change));
  } finally {
    await x.close();
  }
});
