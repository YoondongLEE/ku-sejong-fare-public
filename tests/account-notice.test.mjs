import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { onRequest } from "../functions/api/account-notice.js";

const email = "fixture@korea.ac.kr";
const uid = "fixture-uid";
const origin = "https://ku-sejong-fare.pages.dev";
const endpoint = "https://script.google.com/macros/s/fake/exec";
const reason = "Private test reason";
const env = {
  ACCOUNT_NOTICE: JSON.stringify({ email, uid, endpoint, reason }),
};
const hash = (s) => createHash("sha256").update(s).digest();
const source = readFileSync("services/mail/AccountNotice.gs", "utf8").replace(
  "__AUDIENCE_SHA256__",
  hash(uid + "|" + email).toString("hex"),
);
let now = 100000000,
  sent = [],
  fail = false,
  answer;
const records = new Map();
const context = {
  Date: { now: () => now },
  LockService: {
    getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => records.get(k),
      setProperty: (k, v) => records.set(k, v),
      deleteProperty: (k) => records.delete(k),
    }),
  },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => records.get(k),
      put: (k, v) => records.set(k, v),
      remove: (k) => records.delete(k),
    }),
  },
  MailApp: {
    sendEmail: (m) => {
      if (fail) throw Error();
      assert.equal(m.to, email);
      assert(!m.body.includes(reason));
      sent.push(m.body.match(/\d{8}/)[0]);
    },
  },
  ContentService: {
    MimeType: {},
    createTextOutput: (x) => ({ setMimeType: () => x }),
  },
  Utilities: {
    DigestAlgorithm: {},
    Charset: {},
    computeDigest: (_, s) => [...hash(s)],
    getUuid: randomUUID,
  },
};
vm.runInNewContext(source, context);
const originalFetch = globalThis.fetch;
const redirect = "https://script.googleusercontent.com/macros/echo?test";
globalThis.fetch = async (url, opts) => {
  if (url === redirect) return new Response(answer);
  assert.equal(url, endpoint);
  answer = context.doPost({
    postData: { length: opts.body.length, contents: opts.body },
  });
  return Response.redirect(redirect, 302);
};
async function call(
  action,
  code,
  address = email,
  from = origin,
  config = env,
) {
  const body = JSON.stringify({ email: address, action, code });
  const request = new Request(origin + "/api/account-notice", {
    method: "POST",
    body,
    headers: {
      Origin: from,
      "Content-Type": "application/json",
      "Content-Length": String(body.length),
    },
  });
  const res = await onRequest({ request, env: config });
  assert(res.headers.get("cache-control").includes("no-store"));
  return res.status === 200 ? res.json() : res.status;
}
try {
  assert.deepEqual(await call("status"), { ready: true });
  assert.deepEqual(await call("status", undefined, email, origin, {}), {
    ready: false,
  });
  assert.equal(
    await call("request", undefined, email, "https://example.net"),
    403,
  );
  assert.equal(await call("request", undefined, email, origin, {}), 503);
  assert.deepEqual(await call("request", undefined, "other@example.org"), {
    accepted: true,
  });
  assert.equal(sent.length, 0);
  assert.deepEqual(await call("request", undefined, email.toUpperCase()), {
    accepted: true,
  });
  await call("request");
  assert.equal(sent.length, 1);
  assert.deepEqual(await call("verify", sent[0], "other@example.org"), {});
  assert.deepEqual(
    await call("verify", sent[0], email, origin, {
      ACCOUNT_NOTICE: JSON.stringify({ uid: "other", email, endpoint, reason }),
    }),
    {},
  );
  assert.deepEqual(await call("verify", sent[0]), { reason });
  assert.deepEqual(await call("verify", sent[0]), {});
  now += 61000;
  await call("request");
  now += 600000;
  assert.deepEqual(await call("verify", sent[1]), {});
  await call("request");
  const bad = sent[2] === "00000000" ? "11111111" : "00000000";
  for (let i = 0; i < 5; i++) assert.deepEqual(await call("verify", bad), {});
  assert.deepEqual(await call("verify", sent[2]), {});
  now += 61000;
  fail = true;
  assert.equal(await call("request"), 503);
  fail = false;
  for (let i = 0; i < 7; i++) {
    await call("request");
    now += 61000;
  }
  assert.equal(sent.length, 8);
  console.log(
    "PASS origin, config, recipient, UID, OTP, replay, expiry, attempts, mail failure, limits, no-store",
  );
} finally {
  globalThis.fetch = originalFetch;
}
