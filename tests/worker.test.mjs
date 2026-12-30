import { PGlite } from "@electric-sql/pglite";
// These tests replay historical migrations 008–011, before email-only sponsors.
import { setupBeforeEmailSponsors as setup } from "../tools/demo/server.mjs";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const sql = readFileSync("supabase/migrations/202612240008_worker.sql", "utf8");
const alumniSQL = readFileSync(
  "supabase/migrations/202612240009_alumni.sql",
  "utf8",
);
test("판독 대기열 권한, 중단, 동시 접근, 학번 대조, 기술 실패와 한도", async () => {
  const db = new PGlite();
  const job = async (action, b = {}, actor = "op") =>
    (
      await db.query("select public.fare_ocr($1,$2,$3) as d", [
        actor,
        action,
        JSON.stringify(b),
      ])
    ).rows[0].d;
  const call = async (uid, op, b) =>
    (
      await db.query("select public.fare_guard($1,$1,$2,$3,false) as d", [
        uid,
        op,
        JSON.stringify({ key: crypto.randomUUID(), ...b }),
      ])
    ).rows[0].d;
  const file = async (uid) => {
    const obj = crypto.randomUUID();
    await call(uid, "batch", {
      items: [{ obj, digest: crypto.randomUUID(), size: 30000 }],
    });
    return obj;
  };
  try {
    await db.exec([setup, sql, alumniSQL, alumniSQL].join("\n"));
    assert.equal(
      (
        await db.query(
          "select has_function_privilege('anon','public.fare_ocr(text,text,jsonb)','execute') as allowed",
        )
      ).rows[0].allowed,
      false,
    );
    await assert.rejects(job("take", {}, "s1"), /403/);
    await db.exec(
      "update fare.fare_requests set status='NEEDS_CHANGES' where status='REVIEW'",
    );
    for (const uid of ["s2", "d3"]) {
      await call(uid, "verify", {
        files: [await file(uid)],
        details: { name: "가상", department: "가상학과" },
        member: uid + "-hash",
      });
    }
    assert.deepEqual(await job("take"), {});
    await job("switch", { enabled: true });
    const a = await job("take"),
      b = await job("take");
    assert.ok(a.lease && b.lease && a.lease !== b.lease);
    assert.deepEqual(await job("take"), {});
    await job("switch", { enabled: false });
    await job("finish", {
      lease: a.lease,
      matched: true,
      check_member: "s2-hash",
    });
    await job("switch", { enabled: true });
    assert.deepEqual(await job("context", { lease: a.lease }), {});
    const task = await job("take");
    assert.equal((await job("context", task)).details.role, "student");
    await job("finish", { ...task, matched: true, check_member: "s2-hash" });
    await job("finish", { ...task, matched: true, check_member: "s2-hash" });
    assert.equal((await job("status")).approved, 1);
    assert.equal((await call("s2", "me", {})).verification, "APPROVED");
    const al = await job("take");
    await job("finish", { ...al, matched: true, check_member: "wrong" });
    assert.ok((await job("status")).issues[al.files[0]]);
    assert.equal((await call("d3", "me", {})).verification, "REVIEW");
    // An older pending application must not bind an unverified number to a profile.
    await db.exec(
      "update fare.scan_work set issue=null where issue is not null",
    );
    const legacy = await job("take");
    assert.equal((await job("context", legacy)).details.role, "alumni");
    await job("finish", { ...legacy, matched: true });
    assert.equal((await call("d3", "me", {})).verification, "APPROVED");
    assert.equal(
      (await db.query("select member from fare.profiles where uid='d3'"))
        .rows[0].member,
      null,
    );
    await call("guest", "join", { role: "alumni" });
    await call("guest", "verify", {
      files: [await file("guest")],
      details: { name: "김가상", department: "검증학과" },
    });
    const alumni = await job("take");
    assert.equal((await job("context", alumni)).details.known, false);
    await job("finish", { ...alumni, matched: true });
    assert.equal((await call("guest", "me", {})).verification, "APPROVED");
    await call("retry", "join", { role: "alumni" });
    await call("retry", "verify", {
      files: [await file("retry")],
      details: { name: "가상", department: "경영학부" },
    });
    const photo = await job("take");
    await job("finish", { ...photo, failed: true });
    assert.deepEqual(await job("take"), {});
    await db.exec(
      "update fare.scan_work set expires=now()-interval '1 second' where lease is not null",
    );
    const retry = await job("take");
    assert.notEqual(photo.lease, retry.lease);
    await job("finish", { ...retry, failed: true });
    assert.equal(
      (await job("status")).issues[photo.files[0]],
      "서버 판독 실패",
    );
    await db.exec("update fare.scan_state set attempts=6000");
    await assert.rejects(job("switch", { enabled: true }), /409/);
    assert.equal((await call("s2", "me", {})).registration, true);
  } finally {
    await db.close();
  }
});

test("학번 미기재 증명서만 별도 심사하며 중복 학번과 재사용 사진은 차단", async () => {
  const db = new PGlite();
  const migration = readFileSync(
    "supabase/migrations/202612240010_certificates.sql",
    "utf8",
  );
  const call = async (who, op, b = {}) =>
    (
      await db.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
        who,
        op,
        JSON.stringify({ ...b, key: crypto.randomUUID() }),
        who === "op",
      ])
    ).rows[0].d;
  const job = async (action, payload = {}) =>
    (
      await db.query("select public.fare_ocr('op',$1,$2) as d", [
        action,
        JSON.stringify(payload),
      ])
    ).rows[0].d;
  const submit = async (user, member, digest = crypto.randomUUID()) => {
    await call(user, "join", { role: "student" });
    const obj = crypto.randomUUID();
    await call(user, "batch", { items: [{ obj, digest, size: 30000 }] });
    await call(user, "verify", {
      files: [obj],
      details: { name: "김가상", department: "경영학과" },
      member,
    });
    return obj;
  };
  try {
    await db.exec(
      [
        setup,
        sql,
        alumniSQL,
        "update fare.fare_requests set status='NEEDS_CHANGES' where status='REVIEW';",
      ].join("\n"),
    );
    await job("switch", { enabled: true });
    const digest = crypto.randomUUID();
    const obj = await submit("st1", "hash1", digest);
    const lease = await job("take");
    await job("finish", { ...lease, issue: "확인 필요 · 학번" });
    await db.exec(migration);
    const retry = await job("take");
    assert.equal(retry.files[0], obj);
    await db.exec(migration);
    assert.ok((await job("context", retry)).obj);
    await job("finish", { ...retry, matched: true, number_absent: true });
    assert.equal((await call("st1", "me")).verification, "APPROVED");
    assert.equal(
      (await db.query("select member from fare.profiles where uid='st1'"))
        .rows[0].member,
      "hash1",
    );
    await submit("st2", "hash1");
    assert.ok((await job("take")).skip);
    await submit("st3", "hash3", digest);
    assert.ok((await job("take")).skip);
    for (const uid of ["st4", "st5", "st6"]) {
      await submit(uid, uid);
      const t = await job("take");
      await job("finish", {
        ...t,
        matched: true,
        ...(uid === "st4"
          ? {}
          : { check_member: "wrong", number_absent: uid === "st5" }),
      });
      assert.equal((await call(uid, "me")).verification, "REVIEW");
    }
    const q = (await call("op", "me")).queue.filter((x) => x.kind === "verify");
    const review = (v, actor = "op") =>
      call(actor, "review", {
        kind: "verify",
        ref: v.ref,
        created: v.created,
        approve: true,
        number_absent: true,
      });
    assert.equal(q.length, 5);
    for (const x of q.filter((x) => x.duplicate || x.details.conflict))
      await assert.rejects(review(x));
    const clean = q.find((x) => !x.duplicate && !x.details.conflict);
    await assert.rejects(review(clean, "st4"));
    await review(clean);
    assert.equal(
      (await call("op", "me")).queue.filter((x) => x.kind === "verify").length,
      4,
    );
  } finally {
    await db.close();
  }
});

test("KUPID 학부 전용, 학번 대조와 동일 증빙에 한한 수동 승인", async () => {
  const db = new PGlite();
  const migration = (name) =>
    readFileSync("supabase/migrations/2026122400" + name + ".sql", "utf8");
  const call = async (who, op, b = {}) =>
    (
      await db.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
        who,
        op,
        JSON.stringify({ ...b, key: crypto.randomUUID() }),
        who === "op",
      ])
    ).rows[0].d;
  const job = async (action, payload = {}) =>
    (
      await db.query("select public.fare_ocr('op',$1,$2) as d", [
        action,
        JSON.stringify(payload),
      ])
    ).rows[0].d;
  const submit = async (
    user,
    member,
    proof = "kupid",
    digest = crypto.randomUUID(),
  ) => {
    await call(user, "join", { role: "student" });
    const obj = crypto.randomUUID();
    await call(user, "batch", { items: [{ obj, digest, size: 30000 }] });
    await call(user, "verify", {
      files: [obj],
      details: {
        name: "김가상",
        department: "경영학과",
        proof,
        idMatched: true,
      },
      member,
    });
    return obj;
  };
  const pending = async (obj) =>
    (await call("op", "me")).queue.find((v) => v.files?.includes(obj));
  const review = (v, extra = {}) =>
    call("op", "review", {
      kind: "verify",
      ref: v.ref,
      created: v.created,
      approve: true,
      kupid_reviewed: true,
      ...extra,
    });
  try {
    await db.exec(
      [
        setup,
        sql,
        alumniSQL,
        migration("10_certificates"),
        "update fare.fare_requests set status='NEEDS_CHANGES' where status='REVIEW';",
      ].join("\n"),
    );
    const old = await submit("old", "hash0", "certificate");
    await db.exec(migration("11_kupid"));
    await db.exec(migration("11_kupid"));
    await assert.rejects(review(await pending(old), { number_absent: true }));
    await assert.rejects(review(await pending(old), { check_member: "hash0" }));
    await assert.rejects(submit("invalid", "hash0", "certificate"));
    await job("switch", { enabled: true });
    const prior = await job("take");
    await job("finish", { ...prior, matched: true, check_member: "hash0" });
    assert.equal((await call("old", "me")).verification, "REVIEW");
    const digest = crypto.randomUUID();
    const obj = await submit("under1", "hash1", "kupid", digest);
    await assert.rejects(review(await pending(obj)));
    const task = await job("take");
    await job("finish", {
      ...task,
      kupid: true,
      check_member: "hash1",
      issue: "이름 확인 필요",
    });
    const q = await pending(obj);
    assert.equal(q.details.idMatched, true);
    await assert.rejects(review(q, { check_member: "wrong" }));
    await assert.rejects(review(q, { number_absent: true }));
    await review(q);
    assert.equal((await call("under1", "me")).verification, "APPROVED");
    const bad = await submit("under2", "hash2");
    await job("finish", {
      ...(await job("take")),
      kupid: true,
      matched: true,
      check_member: "wrong",
    });
    await assert.rejects(review(await pending(bad)));
    await review(await pending(bad), { check_member: "hash2" });
    await submit("under3", "hash3");
    await job("finish", {
      ...(await job("take")),
      kupid: true,
      matched: true,
      check_member: "hash3",
    });
    assert.equal((await call("under3", "me")).verification, "APPROVED");
    for (const dup of [
      await submit("under4", "hash3"),
      await submit("under5", "hash5", "kupid", digest),
    ]) {
      const v = await pending(dup);
      assert.equal((await job("take")).skip, true);
      await assert.rejects(
        review(v, { check_member: v.details.conflict ? "hash3" : "hash5" }),
      );
    }
    const gradDoc = await submit("gradStudent", "hash6");
    await job("finish", {
      ...(await job("take")),
      kupid: true,
      issue: "대학원 과정 · 학부생만 신청 가능",
    });
    await assert.rejects(
      review(await pending(gradDoc), { check_member: "hash6" }),
    );
    await call("graduate", "join", { role: "alumni" });
    const doc = crypto.randomUUID();
    await call("graduate", "batch", {
      items: [{ obj: doc, digest: crypto.randomUUID(), size: 30000 }],
    });
    await call("graduate", "verify", {
      files: [doc],
      details: { name: "김가상", department: "경영학과" },
    });
    await job("finish", { ...(await job("take")), matched: true });
    assert.equal((await call("graduate", "me")).verification, "APPROVED");
  } finally {
    await db.close();
  }
});
