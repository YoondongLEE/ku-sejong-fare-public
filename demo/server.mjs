import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
export const setupBeforeEmailSponsors = [
  "create role anon; create role authenticated; create role service_role;",
  ...[
    "supabase/migrations/202612240001_fare.sql",
    "supabase/migrations/202612240002_r2_guard.sql",
    "supabase/migrations/202612240003_person_cap.sql",
    "supabase/migrations/202612240004_review.sql",
    "supabase/migrations/202612240005_scoped_writes.sql",
    "supabase/migrations/202612240006_statistics.sql",
    "supabase/migrations/202612240007_refund_terms.sql",
    "supabase/migrations/202612240012_verified_counts.sql",
    "supabase/migrations/202612240017_home_lists.sql",
    "supabase/migrations/202612240018_direct_matching.sql",
    "supabase/migrations/202612240019_travel_date_reports.sql",
    "demo/seed.sql",
  ].map((x) => readFileSync(x, "utf8")),
].join("\n");
export const setup =
  setupBeforeEmailSponsors +
  "\n" +
  readFileSync("supabase/migrations/202612240020_email_sponsors.sql", "utf8") +
  "\n" +
  readFileSync("supabase/migrations/202612240021_carpool.sql", "utf8") +
  "\n" +
  readFileSync("supabase/migrations/202612240022_public_carpools.sql", "utf8") +
  "\n" +
  readFileSync("supabase/migrations/202612240023_sponsor_info.sql", "utf8") +
  "\n" +
  readFileSync("supabase/migrations/202612240024_direct_transfer.sql", "utf8");
export async function local() {
  const db = new PGlite();
  await db.exec(setup);
  // Only staged demo fixtures stand in for new student submissions.
  await db.exec(
    "update fare.refund_acceptances set account_consent='matched-account-v1' where actor ~ '^test[0-9]+$'",
  );
  await db.exec(
    `insert into fare.reservations(req,sponsor,expires,active,seen,posting) values(84,'d1',now(),false,now(),'{"message":"먼 길 고생했어요. 안전하게 귀가하세요!"}');`,
  );
  await db.exec(`
    update fare.fare_requests set posting='{"department":"경제통계학부","cohort":"24"}'
      where owner ~ '^test[0-9]+$' and status='OPEN' and posting is null;
    insert into fare.carpools(owner,kind,origin,destination,departure,seats,note,chat) values
    ('d1','driver','서울역','세종캠퍼스',date_trunc('hour',now())+interval '3 hours',3,'서울역 15번 출구에서 만나요. 작은 짐은 실을 수 있어요.','https://open.kakao.com/o/demoDriver'),
    ('s1','rider','세종캠퍼스','대전역',date_trunc('hour',now())+interval '8 hours',2,'총회 후 함께 돌아갈 두 명입니다.','https://open.kakao.com/o/demoRider');
  `);
  const rpc = async (who, op, b = {}) =>
    (
      await db.query("select public.fare_guard($1,$2,$3,$4,$5) as data", [
        who,
        who,
        op,
        JSON.stringify({ key: randomUUID(), ...b, ownerUid: "op" }),
        who === "op" || !who,
      ])
    ).rows[0].data;
  const clean = async () => {
    for (const obj of await rpc(null, "clean"))
      await rpc(null, "deleted", { obj, ok: true });
  };
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    try {
      if (
        !/^127\.0\.0\.1:\d+$/.test(req.headers.host) ||
        req.headers.origin !== "http://" + req.headers.host ||
        req.method !== "POST"
      )
        throw Error("403");
      let data = "";
      for await (const part of req) {
        data += part;
        if (data.length > 10000) throw Error("422");
      }
      const { who, op, b } = JSON.parse(data);
      if (
        !/^(s[12]|d[123]|op|guest|demo-[\da-f-]+)$/.test(who) ||
        ["clean", "deleted"].includes(op)
      )
        throw Error("403");
      await rpc(null, "expire");
      if (op === "simulateLimit" && who === "op") {
        await db.query(
          "update fare.r2_limits set reserved=allowance*80/100 where metric='reads' and lock_id is null and ceiling=80",
        );
        await rpc(who, "me");
        return res.end("{}");
      }
      if (["verify", "request"].includes(op)) {
        const items = Array.from(
          { length: op === "request" ? Math.min(4, b.legs.length + 1) : 1 },
          () => ({ obj: randomUUID(), size: 500000 }),
        );
        const permit = await rpc(who, "batch", { items });
        if (!permit.admitted) throw Error("R2_LOCKED");
        b.files = items.map((x) => x.obj);
        if (op === "request") b.cipher = "가상은행 · DEMO-ONLY · 김가상";
        if (op === "verify") {
          if (b.details.number) b.member = who;
          delete b.details.number;
        }
      }
      if (op === "review" && b.kind === "verify")
        b.check_member = (
          await db.query("select uid from fare.profiles where id=$1", [b.ref])
        ).rows[0]?.uid;
      if (op === "retry" && who === "op") {
        await rpc(null, "retry");
        await clean();
        return res.end("{}");
      }
      // Let a demo donor play a synthetic student's optional thank-you.
      if (op === "demoThank") {
        const { rows } = await db.query(
          `select q.owner from fare.fare_requests q join fare.reservations r on r.req=q.id
            where q.id=$1 and r.id=$2 and r.sponsor=$3 and r.sent_at is not null
              and q.owner ~ '^test[0-9]+$' and q.status='RECEIVED'`,
          [b.id, b.rid, who],
        );
        if (!rows.length) throw Error("409");
        await rpc(rows[0].owner, "thank", {
          id: b.id,
          rid: b.rid,
          message: b.message,
        });
        return res.end("{}");
      }
      const out = await rpc(who, op, b);
      if (op === "me" && out.role === "alumni") {
        const simulated = (
          await db.query(
            "select id,owner from fare.fare_requests where status='RECEIVED'",
          )
        ).rows;
        for (const row of out.rows.filter((r) => r.canThank)) {
          const owner = simulated.find((q) => q.id === row.id)?.owner;
          if (owner === "s1") row.demoStudent = true;
          else if (/^test[0-9]+$/.test(owner)) row.demoExample = true;
        }
      }
      if (
        op === "me" &&
        out.role === "alumni" &&
        out.booking &&
        !out.rows.some((row) => row.active)
      ) {
        // Offer a shortcut for visitors landing on /sponsorships after expiry.
        out.demoOffer = (
          await db.query(
            `select id from fare.fare_requests
              where owner ~ '^test[0-9]+$' and status='OPEN' and not reported
              order by id desc limit 1`,
          )
        ).rows[0]?.id;
      }
      if (op === "proof" && typeof out === "string")
        return res.end(JSON.stringify({ demo: true }));
      // The demo has no Firebase project. Simulate one additional unverified account.
      if (op === "me" && out.role === "admin" && !out.frozenAt)
        out.authUsers = out.stats.members + 1;
      if (out?.blocked) throw Error("R2_LOCKED");
      if (["sent", "receive", "review", "retry", "resolveReport"].includes(op))
        await clean();
      res.end(JSON.stringify(op === "reveal" ? { account: out.cipher } : out));
    } catch (err) {
      if (err.message === "R2_LOCKED") {
        res.statusCode = 429;
        return res.end(JSON.stringify({ error: err.message }));
      }
      res.statusCode = err.code === "23505" ? 409 : Number(err.message) || 422;
      res.end("{}");
    }
  };
}
