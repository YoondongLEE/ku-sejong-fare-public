import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
test("계좌 안내 전용 메일 발송, 응답 유실 중복 방지와 발송 한도", () => {
  const sent = [],
    props = new Map([["mailKey", "test"], ["mailEndpoint", "https://api.example.org/functions/v1/fare/accountMail"]]);
  let pending = true,
    error = true,
    quota = 0;
  const ctx = {
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => props.get(k),
        setProperty: (k, v) => props.set(k, v),
        getKeys: () => [...props.keys()],
        deleteProperty: (k) => props.delete(k),
      }),
    },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (m) => sent.push(m),
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        assert.equal(new URL(url).pathname, "/functions/v1/fare/accountMail");
        assert.equal(opts.headers.Authorization, "Bearer test");
        const { action, job } = JSON.parse(opts.payload);
        if (action === "ack") {
          assert.equal(job, id);
          if (error) throw Error("lost");
          pending = false;
        }
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify(
              pending ? { job: id, to: "test@example.org" } : { ok: true },
            ),
        };
      },
    },
  };
  const id = crypto.randomUUID();
  runInNewContext(readFileSync("services/mail/AccountMail.gs", "utf8"), ctx);
  ctx.deliverAccountMail();
  assert.equal(sent.length, 0);
  quota = 2;
  assert.throws(() => ctx.deliverAccountMail(), /lost/);
  error = false;
  ctx.deliverAccountMail();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "test@example.org");
  assert.match(sent[0].body, /https:\/\/ku-sejong-fare\.pages\.dev\/my/);
  assert.ok(!sent[0].body.includes(id));
  assert.deepEqual([...props.keys()], ["mailKey", "mailEndpoint"]);
});
