// Run against a Pages build with node tests/auth-mail.mjs <build directory>.
// All Firebase and application requests are intercepted, including navigations.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const base = resolve(process.argv[2] || "dist");
const origin = "https://ku-sejong-fare.pages.dev";
const browser = await chromium.launch({ channel: "chrome" });
async function check(test) {
  const page = await browser.newPage({
    viewport: { width: 393, height: 750 },
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  const mail = "mock@korea.ac.kr";
  const messages = [];
  let signupCount = 0;
  const requests = [];
  let summaryCount = 0;
  const signup = [
    "signup",
    "offline",
    "QUOTA_EXCEEDED",
    "TOO_MANY_ATTEMPTS_TRY_LATER",
    "existing",
    "closed",
  ].includes(test);
  await page.route("**/*", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const path = u.pathname;
    if (u.origin === origin && path === "/api/account-notice") {
      const data = req.postDataJSON();
      if (data.action === "status") {
        assert.deepEqual(data, { action: "status" });
        return route.fulfill({ json: { ready: test !== "unavailable" } });
      }
      requests.push(data);
      return route.fulfill({
        json:
          data.action === "request"
            ? { accepted: true }
            : data.code === "12345678"
              ? { reason: "테스트 증빙 불일치" }
              : {},
      });
    }
    if (u.origin === origin) {
      if (req.isNavigationRequest())
        return route.fulfill({ path: base + "/index.html" });
      if (!existsSync(base + path)) return route.abort();
      return route.fulfill({ path: base + path });
    }
    const reply = (data, status = 200) =>
      route.fulfill({
        status,
        json: data,
        headers: { "Access-Control-Allow-Origin": origin },
      });
    const reject = (message) => reply({ error: { code: 400, message } }, 400);
    if (u.host === "identitytoolkit.googleapis.com") {
      const method = path.split(":").pop();
      if (method === "signUp") {
        signupCount++;
        if (test === "existing") return reject("EMAIL_EXISTS");
      }
      if (
        method === "signInWithPassword" &&
        ["disabled", "unavailable"].includes(test)
      )
        return reject("USER_DISABLED");
      if (method === "signInWithPassword" && test === "wrong")
        return reject("INVALID_LOGIN_CREDENTIALS");
      if (["signUp", "signInWithPassword"].includes(method))
        return reply({
          idToken: "mock-only",
          refreshToken: "mock-test",
          expiresIn: "3600",
          localId: "demo",
          email: mail,
        });
      if (method === "lookup")
        return reply({
          users: [
            {
              localId: "demo",
              email: mail,
              emailVerified: test === "photo",
              createdAt: String(Date.now()),
            },
          ],
        });
      if (method === "sendOobCode") {
        const { requestType, continueUrl } = req.postDataJSON();
        messages.push({ requestType, continueUrl });
        if (test === "offline" && messages.length === 1) return route.abort();
        if (test === "QUOTA_EXCEEDED" || test === "TOO_MANY_ATTEMPTS_TRY_LATER")
          return reject(test);
        return reply({ email: mail });
      }
    }
    if (u.host.endsWith(".supabase.co")) {
      if (path.endsWith("/summary")) {
        summaryCount++;
        return signup && !messages.length
          ? reply({
              registration: test !== "closed",
              booking: true,
              intake: true,
            })
          : reply({}, 503);
      }
      if (path.endsWith("/me"))
        return reply({
          registration: true,
          role: "student",
          rows: [],
          intake: true,
          verification: "PENDING",
          certificateUploadVersion: 2,
        });
    }
    return route.abort();
  });
  if (test === "photo")
    await page.addInitScript(() => {
      const interval = window.setInterval;
      window.setInterval = (fn, ms, ...args) => {
        if (ms === 60000) window.tick = fn;
        return interval(fn, ms, ...args);
      };
      const orig = window.fetch;
      window.fetch = (target, ...opts) =>
        window.fixtureTimeout && String(target).endsWith("/me")
          ? Promise.reject(
              new DOMException("Request timed out", "TimeoutError"),
            )
          : orig(target, ...opts);
    });
  await page.goto(origin + (signup ? "/signup?request=12" : "/login"));
  await page.locator("input[type=email]").fill(mail);
  await page.locator("input[type=password]").fill("fixture-only-placeholder");
  if (signup) await page.locator(".agree input").check();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const banner = page.locator("main > [role=alert]");
  if (test === "reset") await button("비밀번호 재설정").click();
  else await page.locator("form button.primary:not([type=button])").click();
  if (test === "photo") {
    await page.waitForURL("**/verify");
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles("public/korea-university.png");
    await page.getByText("사진 바꾸기", { exact: true }).waitFor();
    await page.evaluate(() => {
      window.fixtureTimeout = true;
      window.tick();
    });
    assert.match(await banner.innerText(), /서버 응답이 지연/);
    assert.notEqual(
      await banner.evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgba(0, 0, 0, 0)",
    );
    assert(await page.getByText("사진 바꾸기", { exact: true }).isVisible());
  } else if (test === "existing") {
    await page
      .getByText("이미 가입된 이메일입니다.", { exact: true })
      .waitFor();
  } else if (test === "closed") {
    assert.match(await banner.innerText(), /신규 가입 기간/);
  } else if (test === "unavailable") {
    await page.getByText(/계정 상태 확인이나 이의 신청/).waitFor();
    assert.equal(requests.length, 0);
    assert.equal(await button("이메일로 확인 코드 받기").count(), 0);
  } else if (test === "disabled") {
    const send = button("이메일로 확인 코드 받기");
    await send.waitFor();
    assert.equal(requests.length, 0);
    assert.equal(await page.locator("input[type=password]").count(), 0);
    const reason = page.getByText("테스트 증빙 불일치");
    assert.equal(await reason.count(), 0);
    await send.click();
    const field = page.getByLabel("확인 코드 8자리");
    await field.fill("00000000");
    const confirm = button("안내 확인하기");
    await confirm.click();
    await page.getByText(/코드가 일치하지/).waitFor();
    assert.equal(await reason.count(), 0);
    await field.fill("12345678");
    await confirm.click();
    await reason.waitFor();
    assert.deepEqual(requests, [
      { action: "request", email: mail },
      { action: "verify", email: mail, code: "00000000" },
      { action: "verify", email: mail, code: "12345678" },
    ]);
    assert.equal(page.url(), origin + "/login");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await button("로그인 화면으로 돌아가기").click();
    assert.equal(await reason.count(), 0);
    assert.equal(await page.locator("input[type=password]").inputValue(), "");
  } else if (test === "wrong") {
    assert.match(await banner.innerText(), /이메일 주소와 비밀번호/);
  } else if (test === "reset") {
    assert.match(await banner.innerText(), /비밀번호 재설정 링크/);
    assert.equal(messages[0].requestType, "PASSWORD_RESET");
  } else {
    await page.waitForURL(
      origin + "/verify-email" + (signup ? "?request=12" : ""),
    );
    const resend = button("인증 메일 재발송");
    await resend.waitFor();
    const notice = page.getByRole("heading", {
      name: "스팸메일함도 꼭 확인해 주세요",
    });
    assert(await notice.isVisible());
    assert(
      await notice.evaluate(
        (el) =>
          parseFloat(getComputedStyle(el).fontSize) >= 22 &&
          el.getBoundingClientRect().bottom <= window.innerHeight &&
          document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    if (test === "login") {
      assert.equal(messages.length, 0);
      await resend.click();
    }
    const error = {
      offline: /네트워크 연결/,
      QUOTA_EXCEEDED: /이용 한도/,
      TOO_MANY_ATTEMPTS_TRY_LATER: /일시적으로 제한/,
    }[test];
    if (error) {
      assert.match(await banner.innerText(), error);
      assert.doesNotMatch(await banner.innerText(), /비밀번호/);
      assert(await resend.isEnabled());
    }
    if (test === "offline") {
      const previous = summaryCount;
      await resend.click();
      await banner.filter({ hasText: "발송을 요청했습니다" }).waitFor();
      assert.equal(summaryCount, previous);
    }
    if (!error) assert.match(await banner.innerText(), /발송을 요청했습니다/);
    for (const entry of messages)
      assert.deepEqual(entry, {
        requestType: "VERIFY_EMAIL",
        continueUrl: origin + "/verify-email",
      });
  }
  assert.equal(
    messages.length,
    {
      photo: 0,
      disabled: 0,
      unavailable: 0,
      wrong: 0,
      closed: 0,
      existing: 0,
      offline: 2,
    }[test] ?? 1,
  );
  assert.equal(signupCount, signup && test !== "closed" ? 1 : 0);
  if (!signup) assert.equal(summaryCount, 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("PASS", test);
}
try {
  for (const t of [
    "signup",
    "offline",
    "QUOTA_EXCEEDED",
    "TOO_MANY_ATTEMPTS_TRY_LATER",
    "login",
    "reset",
    "photo",
    "wrong",
    "disabled",
    "unavailable",
    "existing",
    "closed",
  ])
    await check(t);
} finally {
  await browser.close();
}
