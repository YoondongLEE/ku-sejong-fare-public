import { PGlite } from "@electric-sql/pglite";
import { setup } from "../demo/server.mjs";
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
    await call("s2", "attendance", { files: [await file("s2")] });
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
