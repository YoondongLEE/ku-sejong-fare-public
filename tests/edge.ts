import { handle, protect, decode } from "../supabase/functions/fare/handler.ts";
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
  assert.equal((await get("stage")).status, 403);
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
