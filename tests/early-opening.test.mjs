import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID as uuid } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { setup } from "../tools/demo/server.mjs";

test("사전등록에서 조기 개시할 때의 접수·예약·수령과 중복 개시 차단", async () => {
  // Always use a new in-memory database. No production client or network.
  const db = new PGlite();
  try {
    await db.exec(setup);
    await db.exec(`
      truncate fare.fare_requests cascade;
      delete from fare.attendance;
      update fare.events set starts=now()+interval '12 hours', closes=null, cap=null,
        deadline=null, purge=null, uploads=52 where id=1;
    `);
    const production = readFileSync(
      new URL("../supabase/operations/open_fare_early.sql", import.meta.url),
      "utf8",
    );
    const start = (
      await db.query("select starts::text as value from fare.events where id=1")
    ).rows[0].value;
    // Keep the date guard testable after the event.
    const script = production.replace("2026-12-27 09:00:00+09", start);
    const call = async (who, op, body = {}) =>
      (
        await db.query("select public.fare_guard($1,$1,$2,$3,false) as value", [
          who,
          op,
          JSON.stringify({ key: uuid(), ...body }),
        ])
      ).rows[0].value;
    const summary = () => call(null, "summary");
    const before = await summary();
    assert.equal(before.intake, false);
    assert.equal(before.booking, false);
    assert.equal(before.publicLists, undefined);
    const files = [uuid(), uuid()];
    await call("s1", "batch", {
      items: files.map((obj) => ({ obj, size: 5000 })),
    });
    const request = {
      files,
      direction: "오는 길",
      legs: [
        {
          method: "기차",
          route: "서울 → 조치원",
          won: 16500,
          paidAt: "2026-12-23T20:00",
        },
      ],
      publication: "direct-v2",
      accountConsent: "matched-account-v1",
      disputeConsent: "dispute-account-v2",
      disputeCipher: "synthetic-copy",
      department: "경영학부",
      cohort: "26",
      termsAccepted: true,
      termsVersion: "refund-v1",
      cipher: "TEST",
    };
    await assert.rejects(call("s1", "request", request), /409|403/);
    await db.exec("update fare.events set booking=false where id=1");
    await assert.rejects(db.exec(script), /Unexpected event/);
    await db.exec("rollback");
    assert.equal((await summary()).starts, before.starts);
    await db.exec("update fare.events set booking=true where id=1");
    await db.exec(script);
    const opened = await summary();
    assert.equal(opened.intake, true);
    assert.equal(opened.booking, true);
    assert.deepEqual(opened.publicLists, { waiting: [], completed: [] });
    assert(!("cap" in opened));
    await call("s1", "request", request);
    const [row] = (await summary()).publicLists.waiting;
    assert.equal(row.amount, 16500);
    assert.equal(await call("d3", "proof", { id: row.id, slot: 0 }), files[0]);
    await call("d3", "reserve", { id: row.id });
    const [reservation] = (await call("d3", "me")).rows;
    assert(reservation.directTransfer && reservation.consent);
    assert.equal((await call("d3", "reveal", reservation)).cipher, "TEST");
    await call("d3", "sent", reservation);
    await call("s1", "thank", {
      id: row.id,
      rid: reservation.rid,
      message: "감사합니다!",
    });
    await assert.rejects(db.exec(script), /Unexpected event/);
    await db.exec("rollback");
    const end = await summary();
    assert.equal(end.total, 16500);
    assert.equal(end.publicLists.completed.length, 1);
    assert.equal(end.publicLists.completed[0].thanks, "감사합니다!");
    assert.equal(end.starts, opened.starts);
  } finally {
    await db.close();
  }
});
