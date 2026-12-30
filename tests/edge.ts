import { Buffer } from "node:buffer";
import {
  handle,
  protect,
  encryptPayout,
  payoutFields,
  readDisputeAccount,
  requestLeg,
  taxiFields,
  decode,
  redactQueue,
  attachDisputeEmails,
  submittedNumber,
} from "../supabase/functions/fare/handler.ts";
import { hints } from "../supabase/functions/fare/ocr.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import assert from "node:assert/strict";
import { canSubmitStudentProof, isStudentEmail } from "../src/account/studentEmail.ts";
Deno.test("택시 인원은 택시 교통편에만 정수로 전달", () => {
  const leg = {
    method: "택시",
    route: "학교 → 역",
    won: 13000,
    paidAt: "2026-12-27T00:00",
  };
  for (const passengers of [undefined, null, "3", 1.5, 0, -1, 100])
    assert.throws(() => requestLeg({ ...leg, passengers }), /422/);
  for (const passengers of [1, 3, 6]) {
    const trip = { ...leg, passengers };
    assert.deepEqual(requestLeg({ ...trip, note: "제외" }), trip);
  }
  const bus = { ...leg, method: "시내버스" };
  assert.deepEqual(requestLeg(bus), bus);
  assert.throws(() => requestLeg({ ...bus, passengers: 2 }), /422/);
});
Deno.test("재학생 신규 가입은 정확히 korea.ac.kr 도메인만 허용", () => {
  for (const mail of ["user@korea.ac.kr", "demo+student@KOREA.AC.KR"])
    assert.ok(isStudentEmail(mail));
  for (const mail of [
    "x@gmail.com",
    "demo+student@GMAIL.COM",
    "x@sub.korea.ac.kr",
    "x@gmail.com.example.org",
    "x@sub.gmail.com",
    "x@korea.ac.kr.example",
    "a@@korea.ac.kr",
    "@korea.ac.kr",
    "x @korea.ac.kr",
    "x@naver.com",
  ])
    assert.equal(isStudentEmail(mail), false);
});
Deno.test("기존 Gmail 재학생만 학적 인증을 계속 제출할 수 있음", () => {
  const gmail = "demo+student@GMAIL.COM";
  assert.equal(isStudentEmail(gmail), false);
  assert.ok(canSubmitStudentProof(gmail, "student"));
  assert.ok(canSubmitStudentProof("test@korea.ac.kr", "student"));
  for (const role of [undefined, null, "alumni", "admin"])
    assert.equal(canSubmitStudentProof(gmail, role), false);
  for (const mail of [
    "x@sub.gmail.com",
    "x@gmail.com.example.org",
    "x@naver.com",
  ])
    assert.equal(canSubmitStudentProof(mail, "student"), false);
});
const domain = "https://demo.invalid";
const get = (op: string, origin = domain) =>
  handle(new Request(domain + "/" + op, { headers: { origin } }));
Deno.test("운영 비활성, 잘못된 출처와 미인증 요청 차단", async () => {
  for (const k of [
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_ACCOUNT_ID",
    "R2_BUCKET",
    "FIREBASE_PROJECT_ID",
    "ADMIN_UIDS",
  ])
    Deno.env.set(k, "fixture");
  for (const k of ["HMAC_KEY", "ADMIN_FACTOR", "CLEANUP_TOKEN", "ACCOUNT_KEY"])
    Deno.env.set(
      k,
      btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
    );
  Deno.env.set("SITE_ORIGIN", domain);
  Deno.env.set("LIVE_ENABLED", "no");
  assert.equal((await get("summary")).status, 503);
  Deno.env.set("LIVE_ENABLED", "yes");
  assert.equal((await get("me", "https://other.invalid")).status, 403);
  assert.equal((await get("me")).status, 401);
  for (const op of [
    "carpools",
    "carpoolCreate",
    "carpoolClose",
    "carpoolDelete",
  ])
    assert.equal((await get(op)).status, 401);
  assert.equal((await get("stage")).status, 403);
  assert.equal((await get("worker")).status, 403);
  assert.equal(
    (await handle(new Request(domain + "/scan", { method: "POST" }))).status,
    401,
  );
});
Deno.test(
  "개시 직전의 홈 캐시는 정각에 만료되며 서버 시각은 매번 갱신됩니다",
  async () => {
    const getTime = Date.now;
    const fetchOriginal = globalThis.fetch;
    const start = Date.parse("2026-12-27T09:00:00+09:00");
    let now = start - 2000;
    let reads = 0;
    Deno.env.set("SUPABASE_URL", domain);
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
    try {
      Date.now = () => now;
      globalThis.fetch = async () => {
        reads++;
        return Response.json({
          starts: new Date(start).toISOString(),
          registration: true,
          intake: now >= start,
          booking: now >= start,
          publicLists:
            now >= start ? { waiting: [], completed: [] } : undefined,
        });
      };
      const summary = async () => (await get("summary")).json();
      assert.equal((await summary()).intake, false);
      now = start - 1;
      assert.equal((await summary()).serverTime, now);
      assert.equal(reads, 1);
      now = start;
      const open = await summary();
      assert.equal(open.intake, true);
      assert.equal(open.booking, true);
      assert.equal(reads, 2);
    } finally {
      Date.now = getTime;
      globalThis.fetch = fetchOriginal;
    }
  },
);
Deno.test("계좌 암호화 왕복 · 임의 nonce", async () => {
  Deno.env.set(
    "ACCOUNT_KEY",
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
  );
  const a = await protect("가상은행 DEMO");
  assert.notEqual(a, await protect("가상은행 DEMO"));
  assert.equal(await protect(a, true), "가상은행 DEMO");
});
Deno.test("신청 학번은 해당 심사 증빙에만 연결하고 목록에서 제거", async () => {
  Deno.env.set(
    "ACCOUNT_KEY",
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
  );
  const obj = crypto.randomUUID(),
    number = "2026123456";
  const numberCipher = await protect(number, false, "kupid:" + obj);
  const details = {
    proof: "kupid",
    role: "student",
    known: true,
    numberCipher,
  };
  const row = { kind: "verify", files: [obj], details };
  const admin = { role: "admin", queue: [row] };
  assert.equal(await submittedNumber(admin, obj), number);
  assert.equal(
    await submittedNumber({ ...admin, role: "student" }, obj),
    undefined,
  );
  assert.equal(
    await submittedNumber({ ...admin, ended: true }, obj),
    undefined,
  );
  assert.equal(await submittedNumber(admin, "other"), undefined);
  await assert.rejects(protect(numberCipher, true));
  await assert.rejects(
    submittedNumber(
      { ...admin, queue: [{ ...row, files: ["other"] }] },
      "other",
    ),
  );
  for (const change of [
    { kind: "request" },
    { details: { ...details, proof: "certificate" } },
    { details: { ...details, numberCipher: undefined } },
  ])
    assert.equal(
      await submittedNumber({ ...admin, queue: [{ ...row, ...change }] }, obj),
      undefined,
    );
  details.role = "alumni";
  assert.equal(await submittedNumber(admin, obj), undefined);
  const list = JSON.stringify(redactQueue(admin));
  assert(!list.includes(numberCipher) && !list.includes(number));
});
Deno.test("JPEG 재인코딩과 수동 심사 전환", async () => {
  const data = jpeg.encode(
    { width: 120, height: 120, data: new Uint8Array(120 * 120 * 4) },
    80,
  ).data;
  const image = decode(
    "data:image/jpeg;base64," + btoa(String.fromCharCode(...data)),
  );
  assert(image.length > 0);
  assert.throws(() => decode("data:image/jpeg;base64,AAAA"));
  const provider = {
    async compare(): Promise<string[]> {
      throw Error();
    },
  };
  assert.deepEqual(await hints(image), []);
  assert.deepEqual(await hints(image, provider, async () => false), []);
  assert.deepEqual(await hints(image, provider, async () => true), []);
});

import {
  cleanAuth,
  reportAuthUsers,
} from "../supabase/functions/fare/retention.ts";
Deno.test(
  "운영 통계는 관리자를 제외하고 미인증 계정까지 읽기 전용으로 집계",
  async () => {
    Deno.env.set("FIREBASE_PROJECT_ID", "ku-sejong-fare");
    Deno.env.set("ADMIN_UIDS", "admin,second");
    const live = { frozenAt: null, authUsers: null };
    const token = async () => "test";
    const pages: string[] = [];
    const read: typeof fetch = async (input, opts) => {
      const x = new URL(String(input));
      assert.equal(x.pathname, "/v1/projects/ku-sejong-fare/accounts:batchGet");
      assert.equal(opts?.method ?? "GET", "GET");
      assert.equal(
        x.searchParams.get("fields"),
        "users(localId),nextPageToken",
      );
      assert.equal(
        new Headers(opts?.headers).get("authorization"),
        "Bearer test",
      );
      const page = x.searchParams.get("nextPageToken") || "";
      pages.push(page);
      return Response.json({
        users: (page
          ? ["second", "student", "unverified"]
          : ["admin", "student"]
        ).map((localId) => ({ localId })),
        nextPageToken: page ? "" : "next",
      });
    };
    assert.equal(await reportAuthUsers(live, "admin", token, read), 2);
    assert.deepEqual(pages, ["", "next"]);
    const empty = async () => Response.json({ users: [{ localId: "admin" }] });
    assert.equal(await reportAuthUsers(live, "admin", token, empty), 0);
    assert.equal(
      await reportAuthUsers(
        live,
        "admin",
        token,
        async () => new Response(null, { status: 403 }),
      ),
      null,
    );
    assert.equal(
      await reportAuthUsers(live, "admin", token, async () =>
        Response.json({
          users: [{ localId: "admin" }],
          nextPageToken: "repeat",
        }),
      ),
      null,
    );
    assert.equal(await reportAuthUsers(live, "second", token, empty), null);
    let calls = 0;
    const unused = async () => {
      calls++;
      return "unused";
    };
    for (const authUsers of [null, 0, 120]) {
      assert.equal(
        await reportAuthUsers(
          { frozenAt: "final", authUsers },
          "admin",
          unused,
          read,
        ),
        authUsers,
      );
    }
    assert.equal(await reportAuthUsers(live, "student", unused, read), null);
    Deno.env.set("FIREBASE_PROJECT_ID", "different");
    assert.equal(await reportAuthUsers(live, "admin", unused, read), null);
    assert.equal(calls, 0);
  },
);

Deno.test(
  "마감 전 차단, 프로젝트·관리자 보호, 페이지별 집계와 삭제 재확인",
  async () => {
    Deno.env.set("FIREBASE_PROJECT_ID", "ku-sejong-fare");
    Deno.env.set("ADMIN_UIDS", "admin,second");
    const ids = new Set(["admin", "second", "owner", "student", "unverified"]);
    const counts: number[] = [];
    let done = false;
    const system = async (op: string, b: any) => {
      if (op === "authBegin") counts.push(b.count);
      if (op === "authDone") done = true;
      return { keep: ["admin", "owner"] };
    };
    const fake = async (url: any, opts: any) => {
      const x = new URL(url);
      if (x.pathname.endsWith("batchGet")) {
        const offset = x.searchParams.has("nextPageToken") ? 2 : 0;
        return Response.json({
          users: [...ids]
            .slice(offset, offset ? undefined : 2)
            .map((localId) => ({ localId })),
          nextPageToken: offset ? "" : "next",
        });
      }
      assert.equal(x.pathname, "/v1/projects/ku-sejong-fare/accounts:delete");
      ids.delete(JSON.parse(opts.body).localId);
      return Response.json({});
    };
    await cleanAuth(
      async () => ({}),
      async () => {
        throw Error("too early");
      },
      fake as any,
    );
    await cleanAuth(system, async () => "test", fake as any);
    assert.deepEqual([...ids], ["admin", "second", "owner"]);
    assert(!done);
    await cleanAuth(system, async () => "test", fake as any);
    assert.deepEqual(counts, [2, 0]);
    assert(done);
    Deno.env.set("FIREBASE_PROJECT_ID", "different");
    await assert.rejects(cleanAuth(system, async () => "test", fake as any));
  },
);

Deno.test(
  "증명서의 압축 화소 보존, 메타데이터 제거, 용량과 해상도 제한",
  () => {
    const url = (b: Uint8Array) =>
      "data:image/jpeg;base64," + Buffer.from(b).toString("base64");
    const make = (width: number) =>
      jpeg.encode(
        { width, height: 160, data: new Uint8Array(width * 160 * 4) },
        95,
      ).data;
    const original = make(2500);
    const clean = decode(url(original), true);
    const img = jpeg.decode(clean);
    assert.equal(img.width, 2500);
    const scan = (arr: Uint8Array) =>
      Buffer.from(arr).subarray(
        Buffer.from(arr).indexOf(Buffer.from([255, 218])),
      );
    assert.deepEqual(scan(clean), scan(original));
    const decorated = Buffer.concat([
      original.subarray(0, 2),
      Buffer.from([
        255, 225, 0, 6, 69, 120, 105, 102, 255, 254, 0, 5, 71, 80, 83,
      ]),
      original.subarray(2),
      Buffer.from("trailer"),
    ]);
    assert.deepEqual(decode(url(decorated), true), clean);
    assert.throws(() => decode(url(original)));
    assert.throws(() => decode(url(make(2501)), true));
    assert.throws(() => decode(url(make(99)), true));
    assert.throws(() => decode(url(original.subarray(0, -2)), true));
    assert.throws(() => decode(url(new Uint8Array(850001)), true));
    assert.throws(() =>
      decode(url(new Uint8Array([255, 216, 255, 225, 255, 255])), true),
    );
  },
);

Deno.test(
  "계좌 수정과 신청은 같은 필수 입력 검사와 암호화를 사용",
  async () => {
    Deno.env.set(
      "ACCOUNT_KEY",
      btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
    );
    const account = {
      bank: "가상은행",
      number: "0001234567",
      holder: "김가상",
    };
    for (const change of [
      { number: "" },
      { number: 123456 },
      { number: "12345" },
      { number: "123-456" },
      { bank: " " },
      { holder: "" },
    ]) {
      await assert.rejects(encryptPayout({ ...account, ...change }), /422/);
    }
    const cipher = await encryptPayout(account);
    assert(!cipher.includes(account.number));
    const key = crypto.randomUUID();
    const input = { account, key, disputeCipher: "forged" };
    for (const disputeConsent of [
      undefined,
      null,
      false,
      true,
      "dispute-account-v1",
      "",
    ]) {
      await assert.rejects(payoutFields({ ...input, disputeConsent }), /422/);
    }
    // Historical v1 copies stay readable without extending their scope.
    const disputeCipher = await protect(
      JSON.stringify({ bank: account.bank, number: account.number }),
      false,
      "dispute-account-v1:" + key,
    );
    const consent = { cipher: disputeCipher, consentKey: key };
    assert.deepEqual(await readDisputeAccount(consent), {
      bank: account.bank,
      number: account.number,
    });
    const plain = await protect(
      disputeCipher,
      true,
      "dispute-account-v1:" + key,
    );
    assert(!plain.includes(account.holder));
    const version = "dispute-account-v2";
    const current = await payoutFields({ ...input, disputeConsent: version });
    assert(
      current.disputeCipher && !current.disputeCipher.includes(account.holder),
    );
    const response = {
      cipher: current.disputeCipher,
      consentKey: key,
      version,
    };
    assert.deepEqual(await readDisputeAccount(response), account);
    await assert.rejects(readDisputeAccount({ ...consent, version }));
    await assert.rejects(
      readDisputeAccount({ ...response, version: "dispute-account-v1" }),
    );
    await assert.rejects(readDisputeAccount({ ...consent, cipher }));
    await assert.rejects(
      readDisputeAccount({ ...consent, consentKey: crypto.randomUUID() }),
    );
    await assert.rejects(readDisputeAccount({ repeat: true }), /409/);
    assert.equal(await protect(cipher, true), "가상은행 · 0001234567 · 김가상");
  },
);

import { serveAccountMail } from "../supabase/functions/fare/handler.ts";
import {
  accountRecipient,
  verifiedContacts,
} from "../supabase/functions/fare/retention.ts";
import { createHmac, createHash } from "node:crypto";
Deno.test(
  "미해결 송금 신고에서만 관리자에게 검증된 후원자 주소를 표시",
  async () => {
    const before = Deno.env.get("HMAC_KEY");
    const secret = Buffer.alloc(32, 21);
    const row = (uid: string, status = "DISPUTED") => ({
      kind: "request",
      details: {
        rid: crypto.randomUUID(),
        status,
        dispute: {
          reportedAt: new Date().toISOString(),
          contactRef: {
            uid,
            key: createHmac("sha256", secret)
              .update("email:" + uid + "@example.org")
              .digest("base64"),
          },
        },
      },
    });
    const lookup = async (uids: string[]) =>
      verifiedContacts(
        uids,
        async () => "test",
        async (_url, opts) => {
          assert.deepEqual(JSON.parse(String(opts?.body)), {
            localId: ["ok", "other", "bad"],
          });
          return Response.json({
            users: [
              {
                localId: "other",
                email: "changed@example.org",
                emailVerified: true,
              },
              {
                localId: "bad",
                email: "bad@example.org",
                emailVerified: false,
              },
              { localId: "ok", email: "OK@example.org", emailVerified: true },
            ],
          });
        },
      );
    try {
      Deno.env.set("HMAC_KEY", secret.toString("base64"));
      const data: any = {
        role: "admin",
        queue: [
          row("ok"),
          row("other"),
          row("bad"),
          row("ok"),
          row("closed", "RECEIVED"),
        ],
      };
      await attachDisputeEmails(data, true, lookup);
      assert.deepEqual(
        data.queue.map((r: any) => r.details.dispute?.email),
        ["ok@example.org", null, null, "ok@example.org", undefined],
      );
      assert(!JSON.stringify(data).includes("contactRef"));
      for (const role of ["student", "alumni", "admin"]) {
        const denied = { role, queue: [row("ok")] };
        let called = false;
        await attachDisputeEmails(denied, role !== "admin", async () => {
          called = true;
          return new Map();
        });
        assert(!called && !JSON.stringify(denied).includes("dispute"));
      }
      const applicant = () => ({
        contactRef: row("ok").details.dispute.contactRef,
        post: { message: "기록".repeat(60) },
      });
      const report = () => ({
        reportId: crypto.randomUUID(),
        created: new Date().toISOString(),
        id: 1,
        applicant: applicant(),
      });
      const transfer: any = row("bad");
      transfer.details.dispute.applicant = applicant();
      const cases: any = {
        role: "admin",
        reports: [report()],
        queue: [transfer],
      };
      await attachDisputeEmails(
        cases,
        true,
        async () => new Map([["ok", "ok@example.org"]]),
      );
      assert.equal(cases.reports[0].applicant.email, "ok@example.org");
      assert.equal(transfer.details.dispute.applicant.email, "ok@example.org");
      assert.equal(transfer.details.dispute.email, null);
      assert(!JSON.stringify(cases).includes("contactRef"));
      const deniedReports = { role: "admin", reports: [report()] };
      await attachDisputeEmails(deniedReports, false, async () => {
        throw Error("unexpected");
      });
      assert(!("applicant" in deniedReports.reports[0]));
      const offline: any = {
        role: "admin",
        queue: [row("ok")],
        reports: [report()],
      };
      offline.queue[0].details.dispute.applicant = applicant();
      await attachDisputeEmails(offline, true, async () => {
        throw Error("offline");
      });
      assert.equal(offline.queue[0].details.dispute.email, null);
      assert.equal(
        offline.queue[0].details.dispute.applicant.post.message.length,
        120,
      );
      assert.equal(offline.reports[0].applicant.email, null);
      assert(offline.queue[0].details.dispute.reportedAt);
      assert(!JSON.stringify(offline).includes("contactRef"));
    } finally {
      if (before === undefined) Deno.env.delete("HMAC_KEY");
      else Deno.env.set("HMAC_KEY", before);
    }
  },
);
Deno.test(
  "계좌 수정 이메일은 Firebase에서 신청자 한 명의 확인된 가입 주소만 조회",
  async () => {
    const good = {
      localId: "student",
      email: "TEST@example.org",
      emailVerified: true,
    };
    const lookup = (users: unknown[]) =>
      accountRecipient(
        "student",
        async () => "fake",
        async (url, opts) => {
          assert.match(String(url), /accounts:lookup\?fields=users\(/);
          assert.deepEqual(JSON.parse(String(opts?.body)), {
            localId: ["student"],
          });
          return Response.json({ users });
        },
      );
    assert.equal(await lookup([good]), "test@example.org");
    for (const users of [
      [],
      [good, good],
      [{ ...good, disabled: true }],
      [{ ...good, emailVerified: false }],
      [{ ...good, localId: "other" }],
      [{ ...good, email: "a@x.org,b@y.org" }],
      [{ ...good, email: "x\nBcc:a@x.org" }],
    ])
      await assert.rejects(lookup(users), /503/);
  },
);
Deno.test(
  "발송 전용 키와 주소 검증, 처리 중 계좌 변경 시 취소, 주소 임의 지정 차단",
  async () => {
    const token = "a".repeat(64);
    const secret = Buffer.alloc(32, 32);
    const before = Deno.env.get("HMAC_KEY");
    const hash = Deno.env.get("FARE_MAIL_HASH");
    const delivery = crypto.randomUUID();
    const key = createHmac("sha256", secret)
      .update("email:test@example.org")
      .digest("base64");
    const req = (body: unknown = { action: "claim" }, t = token) =>
      new Request(domain + "/accountMail", {
        method: "POST",
        headers: { authorization: "Bearer " + t },
        body: JSON.stringify(body),
      });
    let active = true;
    let calls = 0;
    const queue = async (b: Record<string, unknown>) => {
      calls++;
      if (b.action === "claim") return { uid: "student", key, delivery };
      assert.equal(b.job, delivery);
      return active ? { delivery } : {};
    };
    const lookup = async (uid: string) => {
      assert.equal(uid, "student");
      return "test@example.org";
    };
    try {
      Deno.env.set("HMAC_KEY", secret.toString("base64"));
      Deno.env.delete("FARE_MAIL_HASH");
      await assert.rejects(serveAccountMail(req(), queue, lookup), /403/);
      Deno.env.set(
        "FARE_MAIL_HASH",
        createHash("sha256").update(token).digest("hex"),
      );
      await assert.rejects(
        serveAccountMail(req(undefined, "b".repeat(64)), queue, lookup),
        /403/,
      );
      await assert.rejects(
        serveAccountMail(
          req({ action: "claim", to: "other@example.org" }),
          queue,
          lookup,
        ),
        /422/,
      );
      assert.equal(calls, 0);
      await assert.rejects(
        serveAccountMail(req(), queue, async () => "other@example.org"),
        /503/,
      );
      assert.deepEqual(await serveAccountMail(req(), queue, lookup), {
        job: delivery,
        to: "test@example.org",
      });
      active = false;
      assert.deepEqual(await serveAccountMail(req(), queue, lookup), {});
      assert.deepEqual(
        await serveAccountMail(
          req({ action: "ack", job: delivery }),
          queue,
          lookup,
        ),
        { ok: true },
      );
    } finally {
      if (before) Deno.env.set("HMAC_KEY", before);
      else Deno.env.delete("HMAC_KEY");
      if (hash) Deno.env.set("FARE_MAIL_HASH", hash);
      else Deno.env.delete("FARE_MAIL_HASH");
    }
  },
);

Deno.test(
  "택시 분할 신청은 본인 몫과 증빙 구성, 코드 및 동의를 검사한다",
  () => {
    const taxi = { method: "택시", passengers: 3, won: 10001 };
    const create = {
      legs: [taxi],
      taxiMode: "create",
      taxiConsent: "taxi-v1",
      files: ["photo", "receipt"],
      share: 3335,
    };
    const join = {
      ...create,
      taxiMode: "join",
      taxiCode: "0123456789AB",
      files: ["photo"],
      share: 3333,
    };
    assert.equal(taxiFields(create).share, 3335);
    assert.equal(taxiFields(join).taxiCode, join.taxiCode);
    for (const input of [
      { ...create, share: 3333 },
      { ...create, taxiConsent: null },
      { ...create, taxiCode: join.taxiCode },
      { ...create, legs: [taxi, taxi] },
      { ...join, taxiCode: "bad" },
      { ...join, files: create.files },
      { ...join, legs: [{ ...taxi, method: "자차" }] },
    ])
      assert.throws(() => taxiFields(input), /422/);
  },
);
