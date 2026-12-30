import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("운영 구성(택시 분할 미적용) · 여러 신청, 식비·숙박비 실비, 영수증 재사용 차단, 건별 보완 및 예약", async () => {
  const db = new PGlite();
  const uuid = () => crypto.randomUUID();
  const api = async (actor, op, body = {}) =>
    (
      await db.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
        actor,
        op,
        { key: uuid(), ...body },
        !actor || actor === "op",
      ])
    ).rows[0].d;
  const me = async () => (await api("s1", "me")).rows;
  const submit = async (receipt, patch = {}) => {
    const items = [
      "shared-site-photo",
      receipt,
      ...(patch.legs?.length === 2 ? [uuid()] : []),
    ].map((digest) => ({
      obj: uuid(),
      digest,
      size: 1000,
    }));
    await api("s1", "batch", { items });
    return api("s1", "request", {
      direction: "귀가",
      legs: [
        {
          route: "학교 → 서울",
          method: "기차",
          paidAt: "2026-12-27T00:00",
          won: 12300,
        },
      ],
      publication: "direct-v2",
      department: "경영학부",
      cohort: "26",
      cipher: "test",
      termsAccepted: true,
      termsVersion: "refund-v1",
      accountConsent: "matched-account-v1",
      disputeConsent: "dispute-account-v2",
      disputeCipher: "test",
      files: items.map((i) => i.obj),
      ...patch,
    });
  };
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    const dir = "supabase/migrations/";
    const patch = readFileSync(
      dir + "202612240039_repeat_requests.sql",
      "utf8",
    );
    for (const name of readdirSync(dir)
      .filter(
        (n) =>
          n.endsWith(".sql") &&
          n < "202612240039" &&
          !n.startsWith("202612240037"),
      )
      .sort()) {
      await db.exec(readFileSync(dir + name, "utf8"));
      if (name.startsWith("202612240019"))
        await db.exec(readFileSync("tools/demo/seed.sql", "utf8"));
    }
    await db.exec(
      "update fare.events set deadline=null,closes=null where id=1",
    );
    await submit("first");
    const [first] = await me();
    await api("d1", "reserve", { id: first.id });
    const ref = { id: first.id, rid: (await me())[0].rid };
    await db.exec(patch);
    await db.exec(patch);
    assert.equal((await api(null, "summary")).repeatRequestVersion, 1);
    assert.equal((await api("op", "me")).manualDuplicateVersion, 1);
    assert.equal((await me())[0].rid, ref.rid);
    const applicants = (await api("op", "me")).stats.applicants;
    await assert.rejects(submit("first"), /409/);
    await submit("second");
    const [second] = await me();
    await assert.rejects(api("d1", "reserve", { id: second.id }), /409/);
    await api("d1", "reveal", ref);
    await api("d1", "sent", ref);
    for (const obj of await api(null, "clean"))
      await api(null, "deleted", { obj, ok: true });
    assert.equal(
      (await db.query("select * from fare.evidence where req=$1", [first.id]))
        .rows.length,
      0,
    );
    await assert.rejects(submit("first", { direction: "오는 길" }), /409/);
    await submit("third");
    const [third] = await me();
    assert.equal((await me()).length, 3);
    await api("d2", "report", { id: second.id, category: "route" });
    const report = (await api("op", "me")).reports[0];
    await api("op", "resolveReport", {
      id: second.id,
      reportId: report.reportId,
      resolution: "remove",
    });
    const revision = (await me()).find((r) => r.id === second.id);
    assert.ok(revision.revisionVersion);
    await submit("fourth");
    assert.equal((await me()).length, 4);
    await assert.rejects(
      submit("second", { id: second.id, created: "stale" }),
      /409/,
    );
    const resubmit = { id: second.id, created: revision.revisionVersion };
    await submit("second", resubmit);
    await assert.rejects(submit("other", resubmit), /409/);
    assert.equal((await me()).length, 4);
    assert.equal((await me()).find((r) => r.id === third.id).status, "OPEN");
    await api("s1", "cancel", {
      kind: "request",
      id: third.id,
      created: third.cancelVersion,
    });
    await submit("third");
    assert.equal((await me()).length, 4);
    assert.equal((await api("op", "me")).stats.applicants, applicants);
    await assert.rejects(submit("fourth"), /409/);
    await assert.rejects(submit("third"), /409/);
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from fare.audit_log where actor='s1' and action='stage'",
        )
      ).rows[0].n,
      24,
    );
    await assert.rejects(submit("burst"), /429/);
    await db.exec(
      "update fare.audit_log set created=created-interval '2 minutes' where actor='s1' and action='stage'",
    );
    await submit("fifth");
    assert.equal((await me()).length, 5);
    const expenses = readFileSync(dir + "202612240040_expenses.sql", "utf8");
    const oldTerms = (await api(null, "summary")).refundTerms;
    await db.exec(expenses);
    await db.exec(expenses);
    const summary = await api(null, "summary");
    assert.equal(summary.expenseVersion, 1);
    assert.equal(summary.refundTerms.wording, oldTerms.wording);
    assert.match(summary.refundTerms.expense_wording, /식비와 숙박비/);
    const expense = (method, day = 27) => ({
      direction: method,
      legs: [
        {
          method,
          paidAt: "2026-12-" + day + "T00:00",
          route: "행사 참석",
          won: 230000,
        },
      ],
    });
    for (const body of [
      expense("식비", 32),
      { ...expense("식비"), files: [] },
      {
        ...expense("숙박비"),
        legs: [...expense("숙박비").legs, ...expense("식비").legs],
      },
      {
        ...expense("택시", 25),
        direction: "귀가",
        legs: [{ ...expense("택시", 25).legs[0], passengers: 1 }],
      },
      { ...expense("식비"), direction: "귀가" },
      { ...expense("숙박비"), direction: "식비" },
      {
        ...expense("식비"),
        legs: [{ ...expense("식비").legs[0], passengers: 2 }],
      },
    ])
      await assert.rejects(submit(uuid(), body), /422/, JSON.stringify(body));
    await submit("meal", expense("식비", 25));
    await submit("stay", expense("숙박비", 29));
    await assert.rejects(submit("meal", expense("숙박비")), /409/);
    const offers = await api("d2", "offers");
    assert.equal(offers.expenseVersion, 1);
    for (const kind of ["식비", "숙박비"]) {
      const entry = offers.rows.find((r) => r.direction === kind);
      assert.equal(entry.amount, 230000);
      await assert.rejects(
        api("d2", "report", { id: entry.id, category: "travel_date" }),
        /422/,
      );
      assert.equal(entry.legs[0].method, kind);
      assert.equal(
        (
          await db.query(
            "select expense_kind from fare.refund_acceptances where req=$1",
            [entry.id],
          )
        ).rows[0].expense_kind,
        kind,
      );
      await api("d2", "reserve", { id: entry.id });
      const payout = {
        id: entry.id,
        rid: (await me()).find((r) => r.id === entry.id).rid,
      };
      await api("d2", "reveal", payout);
      await api("d2", "sent", payout);
      assert.equal(
        (await me()).find((r) => r.id === entry.id).status,
        "RECEIVED",
      );
    }
    await db.exec(
      "update fare.audit_log set created=created-interval '2 minutes' where actor='s1' and action='stage'",
    );
    await submit("afterExpenses");
  } finally {
    await db.close();
  }
});
