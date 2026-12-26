import { Buffer } from "node:buffer";
import {
  handle,
  protect,
  decode,
  redactQueue,
  submittedNumber,
} from "../supabase/functions/fare/handler.ts";
import { hints } from "../supabase/functions/fare/ocr.ts";
import jpeg from "npm:jpeg-js@0.4.4";
import assert from "node:assert/strict";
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
