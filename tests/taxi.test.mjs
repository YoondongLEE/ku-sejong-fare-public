import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { real, testPool } from "./postgres.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { setup } from "../tools/demo/server.mjs";
const uuid = () => crypto.randomUUID();
async function installProduction(exec) {
  const path = "supabase/migrations/";
  await exec(
    "create role anon; create role authenticated; create role service_role;",
  );
  for (const name of readdirSync(path)
    .filter(
      (n) =>
        n.endsWith(".sql") &&
        n < "202612240041" &&
        !n.startsWith("202612240037"),
    )
    .sort()) {
    await exec(readFileSync(path + name, "utf8"));
    if (name.startsWith("202612240019"))
      await exec(readFileSync("tools/demo/seed.sql", "utf8"));
  }
  const taxi = readFileSync(path + "202612240037_taxi_split.sql", "utf8");
  await exec(taxi);
  await exec(taxi);
}
for (const late of real ? [true] : [false, true])
  test(
    (late ? "운영 순서" : "데모 순서") +
      " · 택시 동승 3명 · 독립 예약·취소·계좌 정정·신고·중복 방지·증빙 수명",
    async () => {
      const db = real ? testPool() : new PGlite();
      const exec = (q) => (real ? db.query(q) : db.exec(q));
      const api = async (w, op, b = {}) =>
        (
          await db.query("select public.fare_guard($1,$1,$2,$3,$4) as d", [
            w,
            op,
            JSON.stringify({ key: uuid(), ...b }),
            !w || w === "op",
          ])
        ).rows[0].d;
      const get = async (w) =>
        (await api(w, "me")).rows.find((r) => r.direction === "귀가");
      const files = async (w, digest) => {
        const items = [uuid(), ...(digest ? [digest] : [])].map((digest) => ({
          obj: uuid(),
          digest,
          size: 100,
        }));
        await api(w, "batch", { items });
        return items.map((i) => i.obj);
      };
      const trip = {
        method: "택시",
        route: "학교 → 서울",
        won: 150002,
        passengers: 3,
        paidAt: "2026-12-27T00:00",
      };
      const common = {
        direction: "귀가",
        legs: [trip],
        department: "경영학부",
        cohort: "26",
        publication: "direct-v2",
        accountConsent: "matched-account-v1",
        disputeConsent: "dispute-account-v2",
        disputeCipher: "test",
        termsAccepted: true,
        termsVersion: "refund-v1",
        cipher: "host-only",
      };
      const create = {
        ...common,
        taxiMode: "create",
        taxiConsent: "taxi-v1",
        share: 50002,
      };
      const cancel = async (w) => {
        const row = await get(w);
        await api(w, "cancel", {
          kind: "request",
          id: row.id,
          created: row.cancelVersion,
        });
      };
      const reserve = async (w, d) => {
        const { id } = await get(w);
        await api(d, "reserve", { id });
        const { rid } = await get(w);
        return { id, rid };
      };
      const proof = (id, slot = 1) => api("d3", "proof", { id, slot });
      const summary = () => api(null, "summary");
      try {
        if (late) await installProduction(exec);
        else await exec(setup);
        await exec(
          "insert into fare.profiles(uid,email_key,role,member) select i,i,'student',i from unnest(array['a','b','c','d','e','s3']) i;insert into fare.verifications(owner,status) select uid,'APPROVED' from fare.profiles where uid in ('a','b','c','d','e','s3');",
        );
        const old = await summary();
        assert.equal(old.taxiSplitVersion, 1);
        assert.equal(old.expenseVersion, 1);
        assert.equal(old.repeatRequestVersion, 1);
        const docs = await files("a", "same");
        for (const invalid of [
          { share: 150002 },
          { taxiConsent: undefined },
          { disputeConsent: null },
          { legs: [trip, trip] },
          { legs: [{ ...trip, passengers: 1 }] },
          { legs: [{ ...trip, method: "기차" }] },
        ])
          await assert.rejects(
            api("a", "taxiRequest", { ...create, files: docs, ...invalid }),
            /422/,
          );
        const key = uuid();
        await api("a", "taxiRequest", { ...create, key, files: docs });
        assert.equal(
          (await api("a", "taxiRequest", { ...create, key, files: docs }))
            .repeat,
          true,
        );
        const host = await get("a");
        assert.equal(host.amount, 50002);
        const code = host.taxiSplit.code;
        assert.match(code, /^[A-F0-9]{12}$/);
        await api("s3", "request", {
          ...common,
          files: await files("s3", "previous-taxi"),
        });
        const preview = (w) => api(w, "taxiPreview", { taxiCode: code });
        assert.deepEqual(await preview("b"), {
          trip,
          direction: "귀가",
          share: 50000,
        });
        assert.deepEqual(await preview("a"), {});
        assert.equal((await preview("s3")).share, 50000);
        for (const w of ["d1", "s2"]) await assert.rejects(preview(w), /403/);
        const duplicate = await files("e", "same");
        await assert.rejects(
          api("e", "taxiRequest", { ...create, files: duplicate }),
          /409/,
        );
        await assert.rejects(
          api("e", "request", { ...common, files: duplicate }),
          /409/,
        );
        const join = async (w, opts = {}) =>
          api(w, "taxiRequest", {
            ...create,
            files: await files(w),
            taxiMode: "join",
            taxiCode: code,
            share: 50000,
            cipher: w,
            ...opts,
          });
        await assert.rejects(join("b", { share: 50001 }), /409/);
        await assert.rejects(join("b", { direction: "오는 길" }), /409/);
        await assert.rejects(
          join("b", { legs: [{ ...trip, route: "조작" }] }),
          /409/,
        );
        await join("b");
        const b = await get("b");
        assert.equal(b.taxiSplit.code, undefined);
        assert.equal(b.legs[0].won, 50000);
        assert.equal(await proof(b.id), docs[1]);
        assert.notEqual(await proof(b.id, 0), docs[0]);
        const offers = await api("d1", "offers");
        assert.equal(offers.rows.find((r) => r.id === b.id).proofCount, 2);
        assert.ok(!JSON.stringify(offers).includes(code));
        assert.ok(!JSON.stringify(await summary()).includes(code));
        assert.match(
          (await summary()).publicLists.waiting.find((r) => r.id === host.id)
            .methods,
          /나눠 신청/,
        );
        await api("d1", "report", { id: b.id, category: "amount" });
        await assert.rejects(proof(b.id), /409/);
        assert.deepEqual(await preview("c"), {});
        const [reported] = (await api("op", "me", { reportApplicants: true }))
          .reports;
        assert.equal(reported.applicant.proofSlots[docs[1]], 1);
        assert.equal(await api("op", "file", { obj: docs[1] }), docs[1]);
        await api("op", "resolveReport", {
          id: b.id,
          reportId: reported.reportId,
          resolution: "dismiss",
        });
        await assert.rejects(api("op", "file", { obj: docs[1] }));
        const h = await reserve("a", "d1");
        assert.equal((await api("d1", "reveal", h)).cipher, "host-only");
        await api("d1", "sent", h);
        await assert.rejects(proof(host.id), /409/);
        assert.equal(await proof(b.id), docs[1]);
        assert.equal((await get("a")).taxiSplit.code, code);
        const raced = await Promise.allSettled([join("c"), join("d")]);
        assert.equal(raced.filter((x) => x.status === "fulfilled").length, 1);
        assert.match(
          raced.find((x) => x.status === "rejected").reason.message,
          /409/,
        );
        const winner = raced[0].status === "fulfilled" ? "c" : "d";
        assert.deepEqual(await preview("e"), {});
        await cancel(winner);
        await join("e");
        assert.equal((await get("a")).taxiSplit.joined, 3);
        const rb = await reserve("b", "d2");
        const re = await reserve("e", "d3");
        await assert.rejects(cancel("e"), /409/);
        const reveal = await api("d2", "reveal", rb);
        assert.equal(reveal.cipher, "b");
        await api("d2", "requestAccountFix", {
          ...rb,
          accountVersion: reveal.accountVersion,
          unpaid: true,
          reason: "bank",
        });
        await assert.rejects(api("d2", "sent", rb), /409/);
        assert.equal((await api("d3", "reveal", re)).cipher, "e");
        await api("d3", "sent", re);
        await api("b", "changeAccount", {
          ...rb,
          accountVersion: reveal.accountVersion,
          cipher: "fixed",
          accountConsent: common.accountConsent,
          disputeConsent: common.disputeConsent,
          disputeCipher: "copy",
        });
        const fixed = await api("d2", "reveal", rb);
        assert.equal(fixed.cipher, "fixed");
        await api("d2", "sent", { ...rb, revealKey: fixed.revealKey });
        assert.equal((await summary()).total, old.total + 150002);
        assert.equal((await get("b")).taxiSplit.completed, 3);
        assert.ok((await api(null, "clean")).includes(docs[1]));
        await api(null, "deleted", { obj: docs[1], ok: true });
        await api("b", "dispute", rb);
        assert.equal((await summary()).total, old.total + 100002);
        assert.equal((await get("e")).status, "RECEIVED");
        assert.equal((await api("op", "disputeAccount", rb)).cipher, "copy");
        await api("b", "receive", rb);
        assert.equal((await summary()).total, old.total + 150002);
        await assert.rejects(
          api("s1", "request", { ...common, files: await files("s1", "same") }),
          /409/,
        );
        const z = await files("s1", "other");
        await api("s1", "taxiRequest", { ...create, files: z });
        const other = (await get("s1")).taxiSplit.code;
        await join(winner, { taxiCode: other });
        await cancel("s1");
        assert.deepEqual(
          await api("s1", "taxiPreview", { taxiCode: other }),
          {},
        );
        assert.equal(await proof((await get(winner)).id), z[1]);
        await cancel(winner);
        assert.ok((await api(null, "clean")).includes(z[1]));
        await api("s1", "request", {
          ...common,
          files: await files("s1", "other"),
        });
        await assert.rejects(
          join(winner, {
            taxiMode: "create",
            taxiCode: undefined,
            share: 50002,
            files: await files(winner, "other"),
          }),
          /409/,
        );
        assert.equal((await get("s1")).amount, 150002);
        await exec("update fare.events set deadline=now() where id=1");
        await api(null, "expire");
        await assert.rejects(preview(winner), /403/);
        await exec("update fare.events set purge=now() where id=1");
        await api(null, "clean");
        assert.equal(
          (await db.query("select * from fare.taxi_groups")).rows.length,
          0,
        );
      } finally {
        if (real) await db.end();
        else await db.close();
      }
    },
  );
