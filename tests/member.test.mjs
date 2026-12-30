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
    const upgrade = text("supabase/migrations/202612240020_email_sponsors.sql");
    for (const f of readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      // Exercise the transition with real pending, returned and approved records.
      if (f >= "202612240020_") continue;
      await db.exec(text("supabase/migrations/" + f));
      if (/^20261224001[5-9]_/.test(f))
        await db.exec(text("supabase/migrations/" + f));
    }
    await db.exec(
      "update fare.events set starts=now()+interval '1 day',deadline=now()+interval '5 days',purge=now()+interval '12 days',intake=true,booking=true,sharing=true,cap=200000,venue='v',notice='n',policy='p',contact='test' where id=1; insert into fare.profiles(uid,email_key,role) values ('op','op','admin')",
    );
    await job("switch", { enabled: true });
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
    const pending = (await call("op", "me")).queue.find(
      (item) => item.details.role === "alumni",
    );
    assert(pending);
    await db.exec(upgrade);
    await db.exec(upgrade);
    const board = text("supabase/migrations/202612240021_carpool.sql");
    await db.exec(board);
    await db.exec(board);
    const feed = text("supabase/migrations/202612240022_public_carpools.sql");
    await db.exec(feed);
    await db.exec(feed);
    await call("fresh", "join", { role: "alumni" });
    for (const who of ["fresh", "alum1", "alum3", "alum5"]) {
      assert.equal((await call(who, "me")).verification, "NOT_REQUIRED");
      assert.deepEqual((await call(who, "offers")).rows, []);
      await assert.rejects(
        call(who, "batch", {
          items: [{ obj: crypto.randomUUID(), size: 100 }],
        }),
        /403/,
      );
      await assert.rejects(
        call(who, "verify", { files: [crypto.randomUUID()] }),
        /403/,
      );
    }
    assert.equal(
      (await call("op", "me")).queue.some(
        (item) => item.details.role === "alumni",
      ),
      false,
    );
    assert.equal(
      (
        await q(
          "select count(*)::int n from fare.scan_pending where details->>'role'='alumni'",
        )
      ).n,
      0,
    );
    assert.equal(
      (
        await q(
          "select count(*)::int n from fare.verifications where owner='fresh'",
        )
      ).n,
      0,
    );
    assert.equal(
      (await q("select status from fare.verifications where owner='alum1'"))
        .status,
      "APPROVED",
    );
    assert.equal((await call("student2", "me")).verification, "NEEDS_CHANGES");
    await assert.rejects(call("op", "file", { obj: pending.files[0] }));
    assert.equal(
      (
        await q(
          "select blocked from fare.evidence e join fare.deletion_jobs d using(obj) where obj=$1",
          [pending.files[0]],
        )
      ).blocked,
      true,
    );
    await assert.rejects(call("student1", "offers"));
    assert.equal((await call("op", "me")).stats.alumni, 9);
    assert.equal((await call(null, "summary")).verifiedCounts.alumni, 9);
  } finally {
    await db.close();
  }
});

test("동일 증빙은 같은 관리자가 원본 열람 후 명시적으로 승인할 때만 허용", async () => {
  const db = new PGlite();
  const uuid = () => crypto.randomUUID();
  const call = async (who, op, b = {}) =>
    (
      await db.query("select public.fare_guard($1,$1,$2,$3,$4) as result", [
        who,
        op,
        { key: uuid(), ...b },
        who.startsWith("admin"),
      ])
    ).rows[0].result;
  const migration = (name) => read("supabase/migrations/" + name, "utf8");
  const patch = migration("202612240038_manual_duplicate.sql");
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    for (const name of readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql") && n < "202612240037")
      .sort())
      await db.exec(migration(name));
    await db.exec(`update fare.events set starts=now(),deadline=now()+interval '5 days',purge=now()+interval '12 days',intake=true,booking=true,sharing=true,cap=200000,venue='v',notice='n',policy='p',contact='test' where id=1;
      insert into fare.profiles(uid,email_key,role) values ('admin1','admin1','admin'),('admin2','admin2','admin');
      insert into fare.seen_images(obj,digest) values(gen_random_uuid(),'seen');`);
    async function submit(uid, member, digest = "seen") {
      const obj = uuid();
      await call(uid, "join", { role: "student" });
      await call(uid, "batch", { items: [{ obj, digest, size: 100 }] });
      await call(uid, "verify", {
        files: [obj],
        member,
        details: { name: "가상인", department: "경영", proof: "kupid" },
      });
      const row = (await call("admin1", "me")).queue.find((v) =>
        v.files.includes(obj),
      );
      assert.equal(row.duplicate, digest === "seen");
      return {
        kind: "verify",
        ref: row.ref,
        created: row.created,
        obj,
        kupid_reviewed: true,
        approve: true,
        reason: "MANUAL_DUPLICATE_V1",
      };
    }
    const b = await submit("student", "unique");
    await db.exec(patch);
    await db.exec(patch);
    assert.equal((await call("admin1", "me")).manualDuplicateVersion, 1);
    assert.equal((await call("student", "me")).verification, "REVIEW");
    const approve = (overrides = {}) =>
      call("admin1", "review", { ...b, ...overrides });
    await assert.rejects(approve(), /409/);
    await call("admin2", "file", { obj: b.obj });
    await assert.rejects(approve(), /409/);
    await call("admin1", "file", { obj: b.obj });
    await assert.rejects(call("student", "review", b));
    for (const invalid of [
      { reason: "" },
      { reason: undefined },
      { reason: "AUTO_OCR_V2", check_member: "unique" },
      { check_member: "unique" },
      { obj: undefined },
      { obj: uuid() },
      { created: "2000-01-01T00:00:00Z" },
      { kupid_reviewed: false },
    ])
      await assert.rejects(approve(invalid));
    await approve();
    await assert.rejects(approve());
    assert.equal((await call("student", "me")).verification, "APPROVED");
    assert.deepEqual(
      (
        await db.query(
          "select actor,target from fare.audit_log where action='manual_kupid_duplicate'",
        )
      ).rows,
      [{ actor: "admin1", target: b.ref }],
    );
    assert.deepEqual(
      (
        await db.query(
          "select v.reason,p.member from fare.verifications v join fare.profiles p on v.owner=p.uid where p.uid='student'",
        )
      ).rows,
      [{ reason: null, member: "unique" }],
    );
    for (const [uid, member, issue] of [
      ["other", "unique"],
      ["grad", "m2", "대학원 과정 확인"],
      ["privacy", "m3", "주민등록번호 항목 확인"],
    ]) {
      const candidate = await submit(uid, member);
      if (issue)
        await db.query(
          "insert into fare.scan_work(obj,tries,issue) values($1,1,$2)",
          [candidate.obj, issue],
        );
      await call("admin1", "file", { obj: candidate.obj });
      await assert.rejects(approve(candidate), /409/);
    }
    const normal = await submit("normal", "m4", "first");
    await call("admin1", "file", { obj: normal.obj });
    await assert.rejects(approve(normal), /409/);
    await approve({ ...normal, reason: "" });
  } finally {
    await db.close();
  }
});
