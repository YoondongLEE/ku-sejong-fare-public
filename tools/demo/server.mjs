// 로컬 데이터베이스를 준비하고 데모 화면이 사용할 요청을 처리한다.
import { demoLists } from "./guestbook.mjs";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// 데모는 가상 계정용 SQL만 선택한다. 운영 전용 작업과 외부 저장소 설정은 실행하지 않는다.
function migration(filename) {
  const path = new URL("../../supabase/migrations/" + filename, import.meta.url);
  return readFileSync(path, "utf8");
}

// worker.test.mjs가 이메일 후원 도입 전의 DB에서 시작하므로 시드 삽입 순서를 유지한다.
export const setupBeforeEmailSponsors = [
  "create role anon; create role authenticated; create role service_role;",
  ...[
    "202612240001_fare.sql",
    "202612240002_r2_guard.sql",
    "202612240003_person_cap.sql",
    "202612240004_review.sql",
    "202612240005_scoped_writes.sql",
    "202612240006_statistics.sql",
    "202612240007_refund_terms.sql",
    "202612240012_verified_counts.sql",
    "202612240017_home_lists.sql",
    "202612240018_direct_matching.sql",
    "202612240019_travel_date_reports.sql",
  ].map(migration),
  readFileSync(new URL("./seed.sql", import.meta.url), "utf8"),
].join("\n");

// 분할 후원 이전 상태를 검사하는 테스트도 같은 초기화 코드를 사용한다.
export const setup = [
  setupBeforeEmailSponsors,
  ...[
    "202612240020_email_sponsors.sql",
    "202612240021_carpool.sql",
    "202612240022_public_carpools.sql",
    "202612240023_sponsor_info.sql",
    "202612240024_direct_transfer.sql",
    "202612240025_cancel_request.sql",
    "202612240026_private_car.sql",
    "202612240027_full_fare.sql",
    "202612240028_waiting_reports.sql",
    "202612240029_account_correction.sql",
    "202612240030_account_mail.sql",
    "202612240031_taxi_passengers.sql",
    "202612240032_offer_availability.sql",
    "202612240033_dispute_contacts.sql",
    "202612240034_dispute_account.sql",
    "202612240035_report_applicant.sql",
    "202612240036_required_dispute_consent.sql",
    "202612240037_taxi_split.sql",
    "202612240039_repeat_requests.sql",
    "202612240040_expenses.sql",
  ].map(migration),
].join("\n");

// 데모 요청을 로컬 데이터베이스에서 처리한다.
export async function local() {
  const db = new PGlite();
  await db.exec(setup);
  // 각 단계는 이전 버전의 함수를 참조하므로 기존 순서와 실행 경계를 보존한다.
  for (const file of [
    "202612240041_shared_funding.sql",
    "202612240043_admin_transfer_status.sql",
    "202612240044_admin_receive.sql",
  ]) {
    await db.exec(migration(file));
  }
  // Only staged demo fixtures stand in for new student submissions.
  await db.exec(
    "update fare.refund_acceptances set account_consent='matched-account-v1' where actor ~ '^test[0-9]+$'",
  );
  await db.exec(
    `insert into fare.reservations(req,sponsor,expires,active,seen,posting) values(84,'d1',now(),false,now(),'{"message":"먼 길 고생했어요. 안전하게 귀가하세요!"}');`,
  );
  await db.exec(`
    update fare.fare_requests set legs=jsonb_build_array(jsonb_build_object(
      'method','자차','route','서울 → 세종캠퍼스','won',amount,'paidAt','2026-12-26T00:00'))
      where id=95 and owner='test95' and status='OPEN';
    update fare.fare_requests set multi_at=created,legs=jsonb_build_array(jsonb_build_object(
      'method','택시' ,'passengers',3,'route','세종캠퍼스 → 오송역','won',amount,'paidAt','2026-12-27T00:00'))
      where id=94 and owner='test94' and status='OPEN';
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
        !/^(s[1234]|d[123]|op|guest|demo-[\da-f-]+)$/.test(who) ||
        ["clean", "deleted"].includes(op)
      )
        throw Error("403");
      if (who === "s3" || who === "s4") {
        await db.query(
          "insert into fare.profiles(uid,email_key,role,member) values ($1,$1,'student',$1) on conflict do nothing",
          [who],
        );
        await db.query(
          "insert into fare.verifications(owner,status) values ($1,'APPROVED') on conflict do nothing",
          [who],
        );
      }
      await rpc(null, "expire");
      if (op === "simulateLimit" && who === "op") {
        await db.query(
          "update fare.r2_limits set reserved=allowance*80/100 where metric='reads' and lock_id is null and ceiling=80",
        );
        await rpc(who, "me");
        return res.end("{}");
      }
      const request = op === "request" || op === "taxiRequest";
      if (op === "verify" || request) {
        const items = Array.from(
          {
            length:
              request && b.taxiMode !== "join"
                ? Math.min(4, b.legs.length + 1)
                : 1,
          },
          () => ({ obj: randomUUID(), size: 500000, digest: randomUUID() }),
        );
        const permit = await rpc(who, "batch", { items });
        if (!permit.admitted) throw Error("R2_LOCKED");
        b.files = items.map((x) => x.obj);
        if (request) b.cipher = "가상은행 · DEMO-ONLY · 김가상";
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
      if (op === "changeAccount") b.cipher = "예시은행 · DEMO-UPDATED · 김가상";
      if (
        (request || op === "changeAccount") &&
        b.disputeConsent === "dispute-account-v2"
      )
        b.disputeCipher = request ? "demo-initial" : "demo-updated";
      const out = await rpc(
        who,
        op,
        who === "op" && op === "me"
          ? { disputeContacts: true, reportApplicants: true }
          : b,
      );
      if (op === "summary" && out.publicLists)
        out.publicLists = await demoLists(db, out.publicLists);
      if (op === "disputeAccount") {
        if (!out.cipher) throw Error("409");
        return res.end(
          JSON.stringify({
            ...(out.cipher === "demo-initial"
              ? { bank: "가상은행", number: "DEMO-ONLY" }
              : { bank: "예시은행", number: "DEMO-UPDATED" }),
            ...(out.version === "dispute-account-v2"
              ? { holder: "김가상" }
              : {}),
          }),
        );
      }
      const mockEmail = (target) => {
        if (!target?.contactRef) return;
        target.email = target.contactRef.uid + "@example.org";
        delete target.contactRef;
      };
      for (const row of out.queue ?? []) {
        mockEmail(row.details?.dispute);
        mockEmail(row.details?.dispute?.applicant);
      }
      for (const report of out.reports ?? []) mockEmail(report.applicant);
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
      if (
        out?.cancelled ||
        ["sent", "receive", "review", "retry", "resolveReport"].includes(op)
      )
        await clean();
      res.end(
        JSON.stringify(
          op === "reveal"
            ? {
                account: out.cipher,
                accountVersion: out.accountVersion,
                revealKey: out.revealKey,
              }
            : out,
        ),
      );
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
