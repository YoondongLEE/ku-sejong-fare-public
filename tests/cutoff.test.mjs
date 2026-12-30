import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../tools/demo/server.mjs";

test("신규 접수 마감 후 기존 신청의 전액·분할 후원은 유지된다", async () => {
  const db = new PGlite();
  const api = async (who, op, body = {}) =>
    (
      await db
        .query("select public.fare_guard($1,$1,$2,$3,$4) as data", [
          who,
          op,
          JSON.stringify({ key: crypto.randomUUID(), ...body }),
          !who,
        ])
        .catch((error) => {
          throw new Error([who, op, error.message, error.where].join(" "));
        })
    ).rows[0].data;
  try {
    await db.exec(setup);
    await db.exec(
      readFileSync(
        "supabase/migrations/202612240041_shared_funding.sql",
        "utf8",
      ),
    );
    await db.exec("update fare.events set deadline=null");
    const draft = async () => {
      const items = [0, 1].map(() => ({
        obj: crypto.randomUUID(),
        digest: crypto.randomUUID(),
        size: 100,
      }));
      await api("s1", "batch", { items });
      return {
        direction: "귀가",
        legs: [
          {
            method: "기차",
            route: "오송 → 서울",
            won: 12000,
            paidAt: "2026-12-27T13:00",
          },
        ],
        department: "경영학부",
        cohort: "26",
        publication: "direct-v2",
        accountConsent: "matched-account-v1",
        disputeConsent: "dispute-account-v2",
        disputeCipher: "synthetic",
        termsAccepted: true,
        termsVersion: "refund-v1",
        cipher: "test",
        files: items.map((i) => i.obj),
      };
    };
    assert.equal((await api(null, "summary")).intake, true);
    await api("s1", "request", {
      ...(await draft()),
      fundingConsent: "multiple-v1",
    });
    const { id } = (await api("s1", "me")).rows[0];
    await api("s1", "request", await draft());
    const full = (await api("s1", "me")).rows.find((r) => r.id !== id);
    const late = await draft();
    await db.exec(
      "update fare.events set closes=clock_timestamp()-interval '1 microsecond'",
    );
    const status = await api(null, "summary");
    assert.equal(status.intake, false);
    assert.equal(status.ended, false);
    assert.equal(status.booking, true);
    assert.equal(status.deadline, null);
    assert.equal(status.registration, true);
    await assert.rejects(api("s1", "request", late), /409/);
    for (const [who, request] of [
      ["d1", { id: full.id }],
      ["d2", { id, portion: 5000, remaining: 12000 }],
      ["d3", { id, portion: 7000, remaining: 7000 }],
    ]) {
      const offers = await api(who, "offers");
      assert.ok(offers.rows.some((row) => row.id === request.id));
      await api(who, "reserve", request);
      const row = (await api(who, "me")).rows.find(
        (row) => row.id === request.id,
      );
      assert.equal(row.amount, request.portion ?? 12000);
      const ref = { id: row.id, rid: row.rid };
      await api(who, "reveal", ref);
      await api(who, "sent", ref);
    }
    assert.equal((await api(null, "summary")).total, status.total + 24000);
  } finally {
    await db.close();
  }
});
