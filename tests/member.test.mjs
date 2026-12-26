import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { readFileSync as read, readdirSync } from "node:fs";
import assert from "node:assert/strict";
test("KUPID 학번 불일치, 미판독, 중복 및 정상 승인 분리", async () => {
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
    await db.exec(text("supabase/migrations/202612240015_alumni_kupid.sql"));
    await db.exec(text("supabase/migrations/202612240016_manual_kupid.sql"));
    await db.exec(text("supabase/migrations/202612240017_home_lists.sql"));
    assert.equal((await call(null, "summary")).publicLists, undefined);
    for (const [i, number, expected] of [
      [1, "other", /입력한 학번과 증빙/],
      [2, undefined, /학번 판독/],
      [3, "m3", null],
      [4, "m3", /중복/],
    ]) {
      const id = "student" + i,
        obj = crypto.randomUUID();
      await call(id, "join", { role: "student" });
      await call(id, "batch", { items: [{ obj, digest: id, size: 60000 }] });
      await call(id, "verify", {
        files: [obj],
        details: {
          name: "홍길동",
          department: "경영학과",
          proof: "kupid",
          numberCipher: "encrypted-" + i,
        },
        member: i === 4 ? "m3" : "m" + i,
      });
      const task = await job("take");
      if (task.lease)
        await job("finish", {
          ...task,
          matched: true,
          kupid: true,
          check_member: number,
        });
      const row = await q(
        "select v.status,v.details->'idMatched' as matched, w.issue from fare.verifications v left join fare.scan_work w on w.obj=$2 where owner=$1",
        [id, obj],
      );
      assert.equal(row.status, expected ? "REVIEW" : "APPROVED");
      if (expected) assert.match(row.issue, expected);
      if (i === 1) assert.equal(row.matched, false);
    }
    for (const i of [1, 2]) {
      const pending = (await call("op", "me")).queue.find(
        (item) => item.details?.numberCipher === "encrypted-" + i,
      );
      const review = {
        kind: "verify",
        ref: pending.ref,
        created: pending.created,
        kupid_reviewed: true,
        approve: true,
      };
      await assert.rejects(
        call("op", "review", { ...review, check_member: "other" }),
        /422/,
      );
      if (i === 2) {
        await call("op", "review", {
          ...review,
          approve: false,
          reason: "학번 확인",
        });
        continue;
      }
      const obj = pending.files[0];
      const manual = { ...review, obj, reason: "" };
      await assert.rejects(call("op", "review", review), /422/);
      await assert.rejects(call("student1", "review", manual));
      await call("op", "file", { obj });
      for (const invalid of [
        { obj: crypto.randomUUID() },
        { reason: "AUTO_OCR_V2" },
        { check_member: "bad" },
        { created: "2000-01-01T00:00:00Z" },
        { kupid_reviewed: false },
      ])
        await assert.rejects(call("op", "review", { ...manual, ...invalid }));
      await call("op", "review", manual);
      await assert.rejects(call("op", "review", manual));
      assert.equal(
        (await q("select member from fare.profiles where uid='student1'"))
          .member,
        "m1",
      );
      assert.equal(
        (
          await q(
            "select count(*)::int as total from fare.audit_log where action='manual_kupid'",
          )
        ).total,
        1,
      );
    }
    for (const i of [1, 2, 3]) {
      const result = await q(
        "select status,details,member from fare.verifications where owner=$1",
        ["student" + i],
      );
      assert.equal(result.status, i === 2 ? "NEEDS_CHANGES" : "APPROVED");
      assert.equal(result.details, null);
      assert.equal(result.member, null);
    }
    for (const [i, proof, submitted, readBack, expect] of [
      [1, true, "alum1", "alum1", "APPROVED"],
      [2, true, "alum2", "alum3", "REVIEW"],
      [3, true, "m3", "m3", "REVIEW"],
      [4, false, undefined, undefined, "APPROVED"],
      [5, true, "alum5", undefined, "REVIEW"],
      [6, true, undefined, undefined, "422"],
      [7, false, "unwanted", undefined, "422"],
      [8, true, "alum1", "alum1", "REVIEW"],
    ]) {
      const id = "alum" + i,
        obj = crypto.randomUUID();
      await call(id, "join", { role: "alumni" });
      await call(id, "batch", { items: [{ obj, digest: id, size: 60000 }] });
      const submit = () =>
        call(id, "verify", {
          files: [obj],
          details: {
            name: "홍길동",
            department: "경영학과",
            ...(proof ? { proof: "kupid" } : {}),
          },
          member: submitted,
        });
      if (expect === "422") {
        await assert.rejects(submit(), /422/);
        continue;
      }
      await submit();
      const task = await job("take");
      if (task.lease)
        await job("finish", {
          ...task,
          matched: true,
          kupid: proof,
          check_member: readBack,
        });
      const row = await q(
        "select v.status,v.details->'idMatched' as matched, p.role,p.member,w.issue from fare.verifications v join fare.profiles p on v.owner=p.uid left join fare.scan_work w on w.obj=$2 where v.owner=$1",
        [id, obj],
      );
      assert.equal(row.status, expect, id + " " + row.issue);
      assert.equal(row.role, "alumni");
      assert.equal(
        row.member,
        expect === "APPROVED" ? (submitted ?? null) : null,
      );
      if (i === 2) assert.equal(row.matched, false);
    }
    // Legacy pending proof without an OCR decision, mismatch, duplicates and exclusions.
    for (const [id, member, digest, issue, allow] of [
      ["legacy", "m10", "new", null, true],
      ["repeat", "m10", "second", null, false],
      ["copied", "m11", "new", null, false],
      ["grad", "m12", "grad", "대학원 과정 확인", false],
    ]) {
      const obj = crypto.randomUUID();
      await call(id, "join", { role: "student" });
      await call(id, "batch", { items: [{ obj, digest, size: 60000 }] });
      await call(id, "verify", {
        files: [obj],
        member,
        details: { name: "가상인", department: "경영", proof: "kupid" },
      });
      if (issue)
        await q(
          "insert into fare.scan_work(obj,issue,tries) values($1,$2,1) returning tries",
          [obj, issue],
        );
      const { ref, created } = (await call("op", "me")).queue.find((v) =>
        v.files?.includes(obj),
      );
      const manual = {
        kind: "verify",
        ref,
        created,
        obj,
        approve: true,
        kupid_reviewed: true,
      };
      await assert.rejects(call("op", "review", manual));
      await call("op", "file", { obj });
      if (allow) await call("op", "review", manual);
      else await assert.rejects(call("op", "review", manual), /409/);
      assert.equal(
        (await call(id, "me")).verification,
        allow ? "APPROVED" : "REVIEW",
      );
    }
    const mismatch = (await call("op", "me")).queue.find(
      (v) => v.details.role === "alumni" && v.details.idMatched === false,
    );
    await call("op", "file", { obj: mismatch.files[0] });
    await call("op", "review", {
      kind: "verify",
      ref: mismatch.ref,
      created: mismatch.created,
      obj: mismatch.files[0],
      approve: true,
      kupid_reviewed: true,
    });
    assert.equal((await call("alum2", "me")).verification, "APPROVED");
  } finally {
    await db.close();
  }
});
