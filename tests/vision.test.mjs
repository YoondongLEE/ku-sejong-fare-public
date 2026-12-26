import test from "node:test";
import { screen, visionCandidates, visionDecision } from "../src/screen.ts";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync as read, readdirSync } from "node:fs";
import assert from "node:assert/strict";
test("Vision requires individual consent, an active lease, a successful probe and remaining budget", async () => {
  const db = new PGlite();
  const text = (p) => read(p, "utf8");
  const q = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const job = async (action, b = {}) =>
    (await q("select public.fare_ocr('op',$1,$2) r", [action, b])).r;
  const call = async (actor, op, b = {}) =>
    (
      await q("select public.fare_guard($1,$1,$2,$3,$4) r", [
        actor,
        op,
        { key: crypto.randomUUID(), ...b },
        actor === "op" || !actor,
      ])
    ).r;
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    for (const f of readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql"))
      .sort())
      await db.exec(text("supabase/migrations/" + f));
    await db.exec(
      "update fare.events set starts=now()+interval '1 day',deadline=now()+interval '5 days',purge=now()+interval '12 days',intake=true,booking=true,sharing=true,cap=200000,venue='v',notice='n',policy='p',contact='test' where id=1; insert into fare.profiles(uid,email_key,role) values ('op','op','admin')",
    );
    await job("switch", { enabled: true });
    const vision = async (action, payload = {}, actor = "op") =>
      (
        await q("select public.fare_vision($1,$2,$3) r", [
          actor,
          action,
          payload,
        ])
      ).r;
    const { token } = await vision("probe");
    assert.ok(token);
    assert.deepEqual(await vision("probe"), {});
    await vision("probeResult", { result: "ready", token });
    await db.exec("update fare.vision_counts set units=899");
    for (let i = 0; i < 3; i++) {
      const id = "student" + i,
        obj = crypto.randomUUID();
      await call(id, "join", { role: "student" });
      await call(id, "batch", { items: [{ obj, digest: id, size: 60000 }] });
      await vision(
        "consent",
        { files: [obj], version: "vision-v1" },
        i ? id : "wrong-user",
      );
      await call(id, "verify", {
        files: [obj],
        details: { name: "홍길동", department: "경영학과", proof: "kupid" },
        member: "m" + i,
      });
      const task = await job("take");
      assert.ok(task.lease);
      const request = { lease: task.lease, files: [obj] };
      assert.deepEqual(
        await vision("reserve", { ...request, files: [crypto.randomUUID()] }),
        {},
      );
      assert.deepEqual(await vision("validate", request), {});
      assert.deepEqual(
        await vision("reserve", request),
        i === 1 ? { ok: true } : {},
      );
      assert.deepEqual(await vision("reserve", request), {});
      assert.deepEqual(
        await vision("validate", request),
        i === 1 ? { ok: true } : {},
      );
      await job("finish", {
        ...task,
        matched: false,
        kupid: true,
        issue: "직접 검토",
      });
      assert.deepEqual(await vision("validate", request), {});
    }
    assert.equal(
      (await q("select min(units) n from fare.vision_counts")).n,
      900,
    );
  } finally {
    await db.close();
  }
});
const scan = (text, c = 95) => ({
  text,
  confidence: c,
  scores: (text.match(/\S+/g) ?? []).map(() => c),
});
const now = Date.parse("2026-12-30T12:00:00+09:00");
const check = (task, scans, extra) => {
  const primary = screen(task, scans, now);
  const indexes = visionCandidates(task, scans, primary, now);
  return {
    indexes,
    primary,
    result: visionDecision(task, scans, primary, indexes, extra, now),
  };
};
test("Vision must independently verify all fields and never override duplicate or ineligible evidence", () => {
  for (const role of ["student", "alumni"]) {
    const task = {
      kind: "verify",
      details: {
        known: true,
        role,
        name: "홍길동",
        department: "경영학과",
        ...(role === "student" ? { proof: "kupid" } : {}),
      },
    };
    const full =
      role === "student"
        ? "학사행정\n학적정보\n기본정보\n홍길동 남\n2016123456\n1학년 재학\n개인정보변경\n학과/전공\n경영학과\n과정\n학사과정"
        : "고려대학교\n졸업증명서\n성명 홍길동\n소속 경영학과";
    const weak = [scan("판독 실패", 30)];
    const { indexes, result } = check(task, weak, [scan(full)]);
    assert.deepEqual(indexes, [0]);
    assert.equal(result.issue, "", role + " " + result.issue);
    if (role === "student") assert.equal(result.checkNumber, "2016123456");
    for (const bad of [
      scan(full, 50),
      scan(full.replace("홍길동", "김가상")),
      scan(full.replace("경영학과", "전산학과")),
    ])
      assert.ok(check(task, weak, [bad]).result.issue);
    assert.deepEqual(
      check({ ...task, duplicate: true }, weak, [scan(full)]).indexes,
      [],
    );
    assert.deepEqual(
      check(
        task,
        [scan(role === "student" ? "대학원 석사" : "졸업생카드")],
        [scan(full)],
      ).indexes,
      [],
    );
    assert.deepEqual(visionCandidates(task, weak, { issue: "" }), []);
  }
});
test("KUPID 학생 이름 줄 오독은 독립 판독에서 전체 정보가 일치할 때만 복구합니다", () => {
  const details = {
    role: "student",
    proof: "kupid",
    known: true,
    name: "홍길동",
    department: "글로벌학부",
  };
  const task = { kind: "verify", details };
  const full =
    "KUPID 학사행정\n학적정보\n기본정보\n홍길동\nHONG,GILDONG\n2016123456\n1학년 재학\n개인정보변경\n학과/전공\n글로벌학부\n과정\n학사과정";
  const weak = scan(full.replace("홍길동", "홍길둥"));
  const source = {
    ...weak,
    variants: [weak, weak],
    portal: {
      desktop: false,
      grade: "1학년",
      status: scan("재학"),
      name: scan("홍길둥", 54),
      original: scan("2016123456"),
      digits: scan("2016123456"),
    },
  };
  const run = (extra) => check(task, [source], [extra]);
  const { primary, indexes, result } = run(scan(full));
  assert.match(
    primary.issue,
    /^KUPID 확인 필요 · 성명 불일치 · 기본정보 이름 줄 · 이름 칸 0회/,
  );
  assert.doesNotMatch(primary.issue, /홍길|2016123456/);
  assert.equal(primary.checkNumber, "2016123456");
  assert.deepEqual(indexes, [0]);
  assert.equal(result.issue, "");
  assert.equal(result.checkNumber, "2016123456");
  for (const bad of [
    weak,
    scan(full, 60),
    scan(full.replace("홍길동", "홍길동민")),
    scan(weak.text + "\n지도교수 홍길동"),
    scan(full.replace("2016123456", "2016123457")),
    scan(full.replace("재학", "휴학")),
    scan(full.replace("글로벌학부", "경영학과")),
    scan(full.replace("학사과정", "석사과정")),
  ])
    assert.ok(run(bad).result.issue);
  for (const other of [
    { ...task, duplicate: true },
    ...[
      { conflict: true },
      { known: false },
      { role: "alumni" },
      { proof: "certificate" },
    ].map((d) => ({ ...task, details: { ...details, ...d } })),
  ])
    assert.deepEqual(visionCandidates(other, [source], primary), []);
  for (const issue of [
    "성명 재판독 결과 불일치",
    "학번 판독 결과 불일치",
    "학적 상태 불일치",
  ])
    assert.deepEqual(visionCandidates(task, [source], { issue }), []);
});
test("Receipts only retry unreadable legs, never cancellations or conflicting totals", () => {
  const task = {
    kind: "request",
    details: {
      status: "REVIEW",
      legs: [12000, 23000].map((won) => ({
        method: "택시",
        route: "서울 → 부산",
        paidAt: "2026-12-27T00:00",
        won,
      })),
    },
  };
  const receipt = (won) =>
    scan(
      "2026-12-27 택시 서울 → 부산 이용완료 결제금액 " +
        won +
        "원 승인번호 " +
        won,
    );
  const good = receipt(12000),
    other = receipt(23000);
  const attempt = check(task, [good, scan("...", 20)], [other]);
  assert.deepEqual(attempt.indexes, [1]);
  assert.equal(attempt.result.issue, "");
  assert.deepEqual(check(task, [good, scan("환불완료")], [other]).indexes, []);
  assert.ok(
    check(task, [good, scan("결제금액 32000원")], [other]).result.issue,
  );
});

test("Vision 졸업생 KUPID에서도 동일한 졸업 표시와 학번을 확인합니다", () => {
  const task = {
    kind: "verify",
    details: {
      known: true,
      role: "alumni",
      proof: "kupid",
      name: "홍길동",
      department: "경영학과",
    },
  };
  const full =
    "학사행정\n학적정보\n기본정보\n홍길동 남\n2016123456\n4학년 졸업\n개인정보변경\n학과/전공\n경영학과\n과정\n학사과정";
  const weak = [scan("판독 실패", 30)];
  assert.deepEqual(check(task, weak, [scan(full)]).result, {
    issue: "",
    checkNumber: "2016123456",
  });
  for (const state of ["재학", "졸업예정", "졸업유예", "수료", "졸업일자"]) {
    assert.ok(
      check(task, weak, [scan(full.replace("졸업", state))]).result.issue,
    );
    assert.deepEqual(
      check(task, [scan(full.replace("졸업", state))], [scan(full)]).indexes,
      [],
    );
  }
});
