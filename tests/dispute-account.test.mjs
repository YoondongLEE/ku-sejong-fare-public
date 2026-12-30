import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { setup } from "../tools/demo/server.mjs";
test("신고 계좌는 별도 동의한 버전만 미해결 중 관리자에게 제공하고 감사 기록과 기한을 지킨다", async () => {
  const x = new PGlite();
  try {
    const migration = readFileSync(
      "supabase/migrations/202612240036_required_dispute_consent.sql",
      "utf8",
    );
    assert(setup.includes(migration));
    await x.exec(setup.slice(0, setup.indexOf(migration)));
    const api = async (w, op, b = {}, extra = w === "op" || !w) =>
      (
        await x.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
          w,
          op,
          JSON.stringify({ key: randomUUID(), ...b }),
          extra,
        ])
      ).rows[0].d;
    const sql = async (q) => (await x.query(q)).rows;
    const stored = async (id) =>
      (await sql("select req from fare.dispute_accounts where req=" + id))
        .length;
    assert.equal(await stored(96), 0);
    assert.equal(
      (
        await sql(
          "select has_table_privilege('service_role','fare.dispute_accounts','SELECT') as granted",
        )
      )[0].granted,
      false,
    );
    await x.exec(
      "update fare.refund_acceptances set account_consent='matched-account-v1' where req>=90; update fare.events set deadline=null,purge=null",
    );
    const edit = async (id, opt = {}) => {
      const { cancelVersion, accountVersion } = (await api("test" + id, "me"))
        .rows[0];
      return api("test" + id, "changeAccount", {
        id,
        created: cancelVersion,
        accountVersion,
        accountConsent: "matched-account-v1",
        cipher: "donor-only",
        ...opt,
      });
    };
    const legacy = {
      disputeConsent: "dispute-account-v1",
      disputeCipher: "separate-secret",
    };
    const key = randomUUID();
    await edit(96, { ...legacy, key });
    await x.exec(migration);
    const consent = { ...legacy, disputeConsent: "dispute-account-v2" };
    for (const invalid of [
      {},
      { disputeCipher: "forged" },
      legacy,
      { ...consent, disputeCipher: null },
      { ...consent, disputeCipher: " " },
      { ...consent, disputeCipher: false },
    ]) {
      await assert.rejects(edit(96, invalid), /422/);
    }
    assert.equal((await api("test96", "me")).rows[0].accountVersion, 1);
    assert.equal(await stored(96), 1);
    assert.equal(
      (
        await sql(
          "select expires-consent_at=interval '168 hours' as bounded from fare.dispute_accounts",
        )
      )[0].bounded,
      true,
    );
    const book = async (id) => {
      await api("d1", "reserve", { id });
      const { rid } = (await api("test" + id, "me")).rows[0];
      const ref = { id, rid };
      await api("d1", "reveal", ref);
      return ref;
    };
    const flags = { disputeContacts: true, reportApplicants: true };
    await api("d1", "report", { id: 96, category: "amount" });
    const [reported] = (await api("op", "me", flags)).reports;
    assert.equal(reported.applicant.contactRef.uid, "test96");
    assert.equal(reported.applicant.post.cohort, "26");
    assert.equal(reported.applicant.consents.account, "matched-account-v1");
    assert.deepEqual(
      reported.files.map((id) => reported.applicant.proofSlots[id]),
      [0, 1],
    );
    assert(!JSON.stringify(reported).includes("separate-secret"));
    assert.equal((await api("op", "me")).reports[0].applicant, null);
    await api("op", "resolveReport", {
      id: 96,
      reportId: reported.reportId,
      resolution: "dismiss",
    });
    assert.equal((await api("op", "me", flags)).reports.length, 0);
    const ref = await book(96);
    assert(
      !JSON.stringify(await api("op", "me", flags)).includes("contactRef"),
    );
    const read = async (b = ref) => api("op", "disputeAccount", b);
    await assert.rejects(read(), /409/);
    await api("d1", "sent", ref);
    assert.deepEqual(
      await sql("select req from fare.payout_accounts where req=96"),
      [],
    );
    await assert.rejects(read(), /409/);
    await api("test96", "dispute", ref);
    const panel = async () => {
      const me = await api("op", "me", flags);
      assert(!JSON.stringify(me).includes("separate-secret"));
      return me.queue.find((q) => q.details?.rid === ref.rid)?.details.dispute;
    };
    assert.equal((await panel()).accountAvailable, true);
    const applicant = (await panel()).applicant;
    assert.equal(applicant.contactRef.uid, "test96");
    assert.equal(applicant.post.department, "경영학부");
    assert.equal(applicant.proofSlots, null);
    for (const who of ["test96", "d1", "d2"])
      assert(
        !JSON.stringify(await api(who, "me", flags)).includes("contactRef"),
      );
    for (const w of ["test96", "d1", "op"])
      await assert.rejects(api(w, "disputeAccount", ref, false), /403/);
    await assert.rejects(read({ ...ref, rid: randomUUID() }), /409/);
    await assert.rejects(read({ ...ref, id: 95 }), /409/);
    await x.exec("update fare.events set sharing=false");
    await assert.rejects(read(), /403/);
    assert.equal((await panel()).accountAvailable, false);
    await x.exec("update fare.events set sharing=true");
    const attempt = { ...ref, key: randomUUID() };
    assert.deepEqual(await read(attempt), {
      cipher: "separate-secret",
      consentKey: key,
      version: "dispute-account-v1",
    });
    assert.deepEqual(await read(attempt), { repeat: true });
    assert.deepEqual(
      await sql(
        "select actor,target from fare.audit_log where action='disputeAccount'",
      ),
      [{ actor: "op", target: ref.rid }],
    );
    await api("test96", "receive", ref);
    assert.equal(await panel(), undefined);
    assert.equal(await stored(96), 0);
    await assert.rejects(read(), /409/);
    const old = await book(95);
    await api("test95", "dispute", old);
    await assert.rejects(read(old), /409/);
    await api("op", "unpaid", { ...old, both: true });
    await edit(94, consent);
    const pending = await book(94);
    await api("test94", "dispute", pending);
    assert.equal((await read(pending)).cipher, "separate-secret");
    assert.equal((await read(pending)).version, "dispute-account-v2");
    await api("op", "unpaid", { ...pending, both: true });
    assert.equal(await stored(94), 0);
    await edit(93, consent);
    const created = (await api("test93", "me")).rows[0].cancelVersion;
    await api("test93", "cancel", { id: 93, kind: "request", created });
    assert.equal(await stored(93), 0);
    await x.exec(
      "update fare.events set deadline=now()+interval '3 days',purge=now()+interval '30 days'",
    );
    await edit(92, consent);
    assert.equal(
      (
        await sql(
          "select expires=deadline+interval '168 hours' as bounded from fare.dispute_accounts cross join fare.events where req=92",
        )
      )[0].bounded,
      true,
    );
    const expired = await book(92);
    await api("test92", "dispute", expired);
    await x.exec(
      "update fare.dispute_accounts set consent_at=now()-interval '2 days',expires=now()-interval '1 day' where req=92",
    );
    await assert.rejects(read(expired), /409/);
    await api(null, "clean");
    assert.equal(await stored(92), 0);
  } finally {
    await x.close();
  }
});
