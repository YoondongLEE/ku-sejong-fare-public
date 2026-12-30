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
  test((late ? "운영 순서" : "데모 순서") + " · 분할 후원과 정산", async () => {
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
    try {
      if (late) await installProduction(exec);
      else await exec(setup);
      const migration = readFileSync(
        "supabase/migrations/202612240041_shared_funding.sql",
        "utf8",
      );
      await exec(migration);
      await exec(migration);
      const stories = readFileSync(
        "supabase/migrations/202612240042_assembly_stories.sql",
        "utf8",
      );
      await exec(stories);
      await exec(stories);
      const transfers = readFileSync(
        "supabase/migrations/202612240043_admin_transfer_status.sql",
        "utf8",
      );
      await exec(transfers);
      await exec(transfers);
      const confirmMigration = readFileSync(
        "supabase/migrations/202612240044_admin_receive.sql",
        "utf8",
      );
      await exec(confirmMigration);
      await exec(confirmMigration);
      const guestbook = readFileSync(
        "supabase/migrations/202612240045_guestbook.sql",
        "utf8",
      );
      await exec(guestbook);
      await exec(guestbook);
      const confirmation = async (ref) => {
        const row = (
          await api("op", "me", { disputeContacts: true })
        ).queue.find((q) => q.details?.rid === ref.rid);
        return {
          ...ref,
          kind: "dispute",
          approve: true,
          created: row.details.dispute.reportedAt,
        };
      };
      const receiptLog = async (rid) =>
        (
          await db.query(
            "select actor,created from fare.audit_log where action='admin_receive' and target=$1",
            [rid],
          )
        ).rows;
      const adminRow = async (rid) =>
        (await api("op", "me")).queue.find((q) => q.details?.rid === rid)
          ?.details;
      const gallery = async (w, op, body = {}) =>
        (
          await db.query("select public.fare_stories($1,$1,$2,$3,$4) as d", [
            w,
            op,
            JSON.stringify({ author: w, ...body }),
            w === "op" || !w,
          ])
        ).rows[0].d;
      const post = { caption: "봄", count: 2, consent: "public-story-v1" };
      await assert.rejects(gallery("d1", "storyStage", post));
      await assert.rejects(
        gallery("s1", "storyStage", { ...post, consent: null }),
      );
      const { id: storyId } = await gallery("s1", "storyStage", post);
      const pic = { storyId, slot: 1 };
      assert.deepEqual(await gallery(null, "storyPhoto", pic), {});
      await assert.rejects(gallery("d1", "storyPublish", pic));
      await gallery("s1", "storyPublish", pic);
      assert.equal((await gallery(null, "storyPhoto", pic)).visible, true);
      assert.deepEqual(
        await gallery(null, "storyPhoto", { ...pic, slot: 2 }),
        {},
      );
      assert.equal((await gallery("s1", "stories")).posts[0].mine, true);
      assert.equal((await gallery(null, "stories")).posts[0].mine, false);
      await assert.rejects(gallery("d1", "storyDelete", pic));
      await gallery("op", "storyDelete", pic);
      assert.deepEqual(await gallery(null, "storyPhoto", pic), {});
      assert.equal((await gallery(null, "storySweep")).items.length, 1);
      await gallery(null, "storyClean", pic);
      assert.deepEqual((await gallery(null, "storySweep")).items, []);
      const old = await api(null, "summary");
      await assert.rejects(api("s1", "taxiPreview", {}));
      await api("s1", "request", {
        ...common,
        files: await files("s1", uuid()),
        fundingConsent: "multiple-v1",
      });
      const { id } = await get("s1");
      const pay = (who, portion, remaining = 150002) =>
        api(who, "reserve", { id, portion, remaining });
      const balance = async (amount) =>
        assert.equal((await api(null, "summary")).total, old.total + amount);
      const details = async (who) =>
        (await api(who, "me")).rows.find((r) => r.id === id);
      const send = async (who) => {
        const r = await details(who);
        const key = { id, rid: r.rid };
        assert.equal((await api(who, "reveal", key)).cipher, "host-only");
        const opened = await adminRow(r.rid);
        assert.equal(opened.status, "REVEALED");
        assert.equal(opened.fixReason, null);
        const seen = (
          await db.query("select seen from fare.reservations where id=$1", [
            r.rid,
          ])
        ).rows[0].seen;
        assert.equal(Date.parse(opened.openedAt), +new Date(seen));
        assert.ok(Number.isFinite(Date.parse(opened.openedAt)));
        await api(who, "sent", key);
        assert.equal(await adminRow(r.rid), undefined);
        await assert.rejects(api(who, "sent", key));
        await assert.rejects(api(who, "reveal", key));
        return key;
      };
      for (const bad of [0, -1, 1.2, 150003, undefined, "50"])
        await assert.rejects(pay("d1", bad));
      const races = await Promise.allSettled([
        pay("d1", 50000),
        pay("d2", 50000),
      ]);
      assert.equal(races.filter((x) => x.status === "fulfilled").length, 1);
      const a = races[0].status === "fulfilled" ? "d1" : "d2",
        b = a === "d1" ? "d2" : "d1";
      assert.equal((await details(a)).amount, 50000);
      await api(a, "cancel", { id, rid: (await details(a)).rid });
      await pay(a, 50000);
      const k1 = await send(a);
      await balance(50000);
      assert.equal((await details(a)).status, "RECEIVED");
      assert.equal((await get("s1")).parts.length, 1);
      assert.equal(
        (await api(b, "offers")).rows.find((r) => r.id === id).amount,
        100002,
      );
      await assert.rejects(
        api("s1", "cancel", {
          id,
          created: (await get("s1")).cancelVersion,
          kind: "request",
        }),
      );
      await assert.rejects(pay(b, 100002));
      await pay(b, 30000, 100002);
      await api("s1", "dispute", k1);
      await balance(0);
      const qa = await api("op", "me", {
        disputeContacts: true,
        reportApplicants: true,
      });
      assert.equal(
        qa.queue.find((q) => q.details.rid === k1.rid).details.amount,
        50000,
      );
      assert.ok((await api("op", "disputeAccount", k1)).cipher);
      const other = await details(b);
      await api(b, "reveal", { id, rid: other.rid });
      assert.equal((await adminRow(other.rid)).status, "REVEALED");
      assert.equal((await adminRow(k1.rid)).status, "DISPUTED");
      const k2 = await send(b);
      await balance(30000);
      await assert.rejects(pay("d3", 70002, 70002));
      await api("s1", "receive", k1);
      await balance(80000);
      await pay("d3", 70002, 70002);
      const k3 = await send("d3");
      await balance(150002);
      assert.equal((await get("s1")).status, "RECEIVED");
      const pub = await api(null, "summary");
      assert.equal(pub.count, old.count + 1);
      assert.equal(
        pub.publicLists.completed.find((r) => r.id === id).sponsors.length,
        3,
      );
      assert.deepEqual(
        pub.publicLists.guestbook,
        Array.from({ length: 3 }, () => ({ count: 1, messages: [] })),
      );
      assert.equal((await api("op", "me")).stats.won, pub.total);
      await api("s1", "thank", { ...k3, message: "고맙습니다" });
      // Simultaneous disputes on a fully funded request are resolved by reservation.
      await api("op", "dispute", k3);
      assert.deepEqual((await api(null, "summary")).publicLists.guestbook, []);
      const part = await confirmation(k3);
      await api("s1", "dispute", k2);
      await balance(50000);
      await assert.rejects(api("op", "receive", { ...part, rid: k1.rid }));
      await assert.rejects(api("op", "receive", { ...part, created: null }));
      await assert.rejects(api("s1", "receive", part));
      await assert.rejects(api(a, "receive", part));
      await api("op", "receive", part);
      assert.equal((await adminRow(k2.rid)).status, "DISPUTED");
      assert.equal(await adminRow(k3.rid), undefined);
      assert.equal((await api(null, "summary")).count, old.count);
      assert.equal((await receiptLog(k3.rid))[0].actor, "op");
      await assert.rejects(api("op", "receive", part));
      await assert.rejects(api("s1", "receive", k3));
      await balance(120002);
      await api("op", "unpaid", { ...k2, both: true });
      await balance(120002);
      assert.equal((await get("s1")).status, "NEEDS_CHANGES");
      const rev = (await get("s1")).revisionVersion;
      await api("s1", "request", {
        ...common,
        id,
        created: rev,
        files: await files("s1", uuid()),
        fundingConsent: "multiple-v1",
      });
      await pay(b, 30000, 30000);
      await send(b);
      await balance(150002);
      await api("s1", "request", {
        ...common,
        files: await files("s1", uuid()),
      });
      const single = (await api("s1", "me")).rows.find(
        (r) => r.status === "OPEN",
      );
      await api(a, "reserve", { id: single.id });
      const direct = {
        id: single.id,
        rid: (await api(a, "me")).rows.find((r) => r.id === single.id).rid,
      };
      await api(a, "reveal", direct);
      await assert.rejects(
        api("op", "receive", { ...direct, kind: "dispute", approve: true }),
      );
      await api(a, "sent", direct);
      await api("op", "dispute", direct);
      const paid = await confirmation(direct);
      await assert.rejects(api("op", "receive", direct));
      await assert.rejects(api("op", "receive", { ...paid, approve: false }));
      await assert.rejects(api("op", "receive", { ...paid, id }));
      await assert.rejects(
        api("op", "receive", { ...paid, created: "2025-01-01" }),
      );
      await assert.rejects(api(a, "receive", paid));
      await assert.rejects(
        db.query("select public.fare_guard('op','op','receive',$1,false)", [
          JSON.stringify({ ...paid, key: uuid() }),
        ]),
      );
      assert.equal((await receiptLog(paid.rid)).length, 0);
      const beforePaid = await api(null, "summary");
      const receiptKey = uuid();
      await api("op", "receive", { ...paid, key: receiptKey });
      assert.ok(
        (await api("op", "receive", { ...paid, key: receiptKey })).repeat,
      );
      await assert.rejects(api("op", "receive", paid));
      await assert.rejects(api("op", "unpaid", { ...direct, both: true }));
      await assert.rejects(api("op", "disputeAccount", direct));
      assert.equal(await adminRow(paid.rid), undefined);
      const log = await receiptLog(paid.rid);
      assert.equal(log.length, 1);
      assert.equal(log[0].actor, "op");
      assert.ok(log[0].created);
      const afterPaid = await api(null, "summary");
      assert.equal(afterPaid.count, beforePaid.count + 1);
      assert.equal(afterPaid.total, beforePaid.total + single.amount);
      await api("s1", "request", {
        ...common,
        files: await files("s1", uuid()),
      });
      const legacy = (await api("s1", "me")).rows.find(
        (r) => r.status === "OPEN",
      );
      assert.ok(legacy.canEnable);
      await assert.rejects(
        api(a, "reserve", { id: legacy.id, portion: 100, remaining: 150002 }),
      );
      const enable = {
        id: legacy.id,
        created: legacy.cancelVersion,
        accountVersion: legacy.accountVersion,
        fundingConsent: "multiple-v1",
      };
      await assert.rejects(api(b, "enableFunding", enable));
      await api("s1", "enableFunding", enable);
      await api(a, "reserve", {
        id: legacy.id,
        portion: 100,
        remaining: 150002,
      });
      const { rid } = (await api(a, "me")).rows.find((r) => r.id === legacy.id);
      const key = { id: legacy.id, rid, accountVersion: legacy.accountVersion };
      await api(a, "reveal", key);
      const opened = await adminRow(rid);
      await api(a, "requestAccountFix", {
        ...key,
        reason: "number",
        unpaid: true,
      });
      assert.equal((await adminRow(rid)).fixReason, "number");
      assert.equal((await api(b, "me")).queue, undefined);
      await api("s1", "changeAccount", { ...common, ...key });
      const corrected = await adminRow(rid);
      assert.equal(corrected.fixReason, null);
      assert.equal(corrected.corrected, true);
      assert.equal(corrected.openedAt, opened.openedAt);
      assert.ok(!JSON.stringify(corrected).includes("host-only"));
    } finally {
      if (real) await db.end();
      else await db.close();
    }
  });
