import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/visits.js";

const origin = "https://site.example.org";
const env = {
  VITE_ORIGIN: origin,
  VISIT_SUPABASE_ORIGIN: "https://db.example.org",
  VISIT_PUBLISHABLE_KEY: "fixture",
};
function request(method, headers = {}) {
  return new Request(origin + "/api/visits", { method, headers });
}

test("방문 증가는 같은 출처에서만 요청하고 쿠키와 방문자 정보를 전달하지 않는다", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return Response.json(100 + calls.length);
  });
  for (const headers of [{}, { origin }, { origin: "https://other.example.org", "X-Visit": "1" }]) {
    assert.equal((await onRequest({ request: request("POST", headers), env })).status, 403);
  }
  assert.equal(calls.length, 0);
  for (const method of ["GET", "POST"]) {
    const res = await onRequest({
      request: request(method, { origin, "X-Visit": "1", cookie: "test=private" }),
      env,
    });
    assert.deepEqual(await res.json(), { visits: 100 + calls.length });
    const [url, init] = calls.at(-1);
    assert.equal(url, "https://db.example.org/rest/v1/rpc/ku_visit_total");
    assert.deepEqual(JSON.parse(init.body), { add_visit: method === "POST" });
    assert.deepEqual(init.headers, { apikey: "fixture", "Content-Type": "application/json" });
    assert.equal(res.headers.get("Cache-Control"), "no-store");
  }
});

test("집계 설정 누락과 집계 서버 오류는 503으로 격리한다", async (t) => {
  const fail = t.mock.method(globalThis, "fetch", async () => Response.json(-1));
  const req = request("GET");
  assert.equal((await onRequest({ request: req, env: {} })).status, 503);
  assert.equal(fail.mock.callCount(), 0);
  assert.equal((await onRequest({ request: req, env })).status, 503);
});
