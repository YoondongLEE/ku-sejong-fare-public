// Run after building with --mode pages --outDir tmp/final-release.
// Exercise the production bundle with simulated lifecycle states, without DB writes.
import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const origin = process.env.TEST_ORIGIN || "https://ku-sejong-fare.pages.dev";
const root = resolve(process.env.RELEASE_DIR || "tmp/final-release");
const bundle = readFileSync(root + "/index.html", "utf8").match(
  /src="(\/assets\/index-.*?js)"/,
)[1];
const live = process.argv.includes("--live");
const browser = await launchBrowser();
try {
  for (const mobile of [true, false]) {
    const p = await browser.newPage({
      viewport: { width: mobile ? 390 : 1280, height: 844 },
      hasTouch: mobile,
      isMobile: mobile,
      ...(mobile && {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/149.0.0.0 Mobile/15E148 Safari/604.1",
      }),
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(live ? 45000 : 20000);
    if (live) {
      p.on("requestfailed", (r) =>
        console.log(
          "Failed",
          new URL(r.url()).pathname,
          r.failure()?.errorText,
        ),
      );
      p.on("pageerror", (e) => console.log(e.message.slice(0, 120)));
      p.on("response", (r) => {
        if (r.status() >= 400 || /summary|ClosingHome|index-.*js/.test(r.url()))
          console.log(
            new URL(r.url()).pathname,
            r.status(),
            r.headers()["content-type"],
          );
      });
    }
    let state = "open";
    if (!live) {
      // Playwright는 나중에 등록한 경로부터 처리한다. 그 외 요청은 외부로 보내지 않는다.
      await p.route("**/*", (route) => route.abort());
      await p.route(origin + "/**", (route) => {
        const path =
          route.request().resourceType() === "document"
            ? "/index.html"
            : new URL(route.request().url()).pathname;
        if (path === "/api/visits")
          return route.fulfill({ json: { visits: 13364 } });
        const file = resolve(root, "." + path);
        assert(file.startsWith(root + "/"));
        return route.fulfill({ path: file });
      });
      await p.route("**/functions/v1/fare/**", (route) => {
        assert.equal(route.request().method(), "GET");
        if (route.request().url().endsWith("/stories"))
          return route.fulfill({ json: { posts: [] } });
        const ended = state === "expired";
        const closes = "2026-12-28T14:59:59.999Z";
        const open = state === "open";
        return route.fulfill({
          json: {
            ended,
            intake: open,
            booking: open || state === "cutoff",
            registration: !ended,
            closes,
            serverTime: open
              ? Date.parse(closes) - 1500
              : Date.parse("2026-12-29T00:30:00+09:00"),
            deadline: ended ? "2026-12-29T00:15:00+09:00" : null,
            venue: "2026년 12월 27일(일) 13시 · 고려대학교 세종캠퍼스 테니스장",
            verifiedCounts: { students: 298, alumni: 219 },
            count: 405,
            total: 9780483,
            waiting: 0,
            publicLists:
              state === "expired"
                ? undefined
                : {
                    waiting: [],
                    completed: Array.from({ length: 15 }, (_, i) => ({
                      id: 2 + i,
                      direction: "식비",
                      methods: "식비",
                      amount: 15000,
                      studentPost: {
                        department: "학과",
                        cohort: "23",
                        message: "신청합니다",
                      },
                      sponsorPost: { message: "응원합니다" },
                    })),
                  },
          },
        });
      });
      await p.goto(origin + "/?preview=closing", {
        waitUntil: "domcontentloaded",
      });
      await p.locator(".share-notice").waitFor();
      // No navigation or manual refresh. The client must fetch the next state.
      const status = p.locator(".invitation .status span");
      assert.equal(await status.innerText(), "신청 접수 중");
      state = "cutoff";
      await status
        .filter({ hasText: "신규 신청 마감" })
        .waitFor({ timeout: 7000 });
      assert.equal(
        await p.locator(".letter-toggle,.service-credits,.farewell").count(),
        0,
      );
      assert.equal(await p.locator("nav a").nth(2).innerText(), "후원하기");
      state = "paused";
    }
    await p.goto(origin + "/", { waitUntil: "domcontentloaded" });
    assert.equal(
      await p.locator("script[type=module]").first().getAttribute("src"),
      bundle,
    );
    await p
      .locator(".letter-toggle")
      .waitFor()
      .catch(async (e) => {
        console.log((await p.locator("body").innerText()).slice(0, 190));
        throw e;
      });
    await p
      .locator(".service-credits a[href='mailto:lydok@naver.com']")
      .waitFor();
    await p.locator("#guestbook").waitFor();
    assert.match(
      await p.locator(".service-credits").innerText(),
      /© 2026 YOONDONG LEE/,
    );
    assert.equal(
      await p.locator(".waiting,.share-notice,#list-carpool").count(),
      0,
    );
    assert.equal(await p.locator(".stats div").count(), 2);
    assert.equal(await p.locator(".participation span").count(), 2);
    assert.equal(await p.locator("nav a").nth(2).innerText(), "나눈 마음");
    await p.evaluate(() => document.fonts.ready);
    for (const width of mobile ? [320, 375, 390] : [901, 1280]) {
      await p.setViewportSize({ width, height: 844 });
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll("nav a")].every(
              (x) => x.scrollWidth <= x.clientWidth + 1,
            ),
        ),
        "layout " + width,
      );
    }
    if (mobile) {
      const c = await p.context().newCDPSession(p);
      const positions = () =>
        p
          .locator("nav, nav a, nav svg, nav span")
          .evaluateAll((els) =>
            els.map((el) => el.getBoundingClientRect().top),
          );
      let fixed;
      // Emulate the browser controls collapsing and expanding during a scroll.
      for (const delta of [0, 24, 60, 100, 60, 24, 0]) {
        await p.setViewportSize({ width: 390, height: 844 + delta });
        await c.send("Emulation.setSmallViewportHeightDifferenceOverride", {
          difference: delta,
        });
        await c.send("Emulation.setSafeAreaInsetsOverride", {
          insets: { bottom: delta ? 0 : 34, bottomMax: 34 },
        });
        await p.evaluate(async (offset) => {
          window.scrollTo(
            0,
            offset === 100 ? document.body.scrollHeight : offset * 6,
          );
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
        }, delta);
        fixed ??= await positions();
        assert.equal(fixed[0], 844 - 65 - 1 - 34);
        assert.deepEqual(await positions(), fixed, "menu moved at +" + delta);
        assert.equal(
          await p
            .locator("nav")
            .evaluate((n) => n.getBoundingClientRect().bottom),
          844 + delta,
        );
        if (delta === 100)
          assert(
            (await p
              .locator("footer")
              .evaluate((f) => f.getBoundingClientRect().bottom)) <= fixed[0],
            "footer hidden",
          );
      }
      console.log(
        "Stable menu, icons and labels throughout 100px viewport change",
      );
    }
    const entry = p.locator(".report-toggle");
    const section = p.locator("#results-body");
    await entry.waitFor();
    assert.equal(await entry.getAttribute("aria-expanded"), "false");
    assert.equal(await section.isVisible(), false);
    assert.equal(
      await p.locator(".ledger + .closing > #results:first-child").count(),
      1,
    );
    await entry.click();
    await section.waitFor();
    assert.equal(await section.locator(".sum b").innerText(), "9,780,483원");
    assert.match(await section.innerText(), /13,364회/);
    assert.doesNotMatch(
      await section.innerText(),
      /후원자별|학번|자동 승인|HTTP/,
    );
    assert.equal(await section.locator("li").count(), 6);
    await section.locator(".units button").last().click();
    assert.equal(await section.locator(".sum b").innerText(), "405건");
    await section.locator(".units button").first().click();
    assert.equal(await section.locator(".sum b").innerText(), "9,780,483원");
    await section.locator(".tail button").click();
    assert.equal(await section.isVisible(), false);
    await p.locator(".letter-toggle").click();
    await p.locator(".handwriting").evaluate((img) => img.decode());
    assert.equal(
      await p.locator(".handwriting").evaluate((img) => img.naturalWidth),
      1620,
    );
    await p.locator(".fold").click();
    for (const idx of [0, 1]) {
      await p.locator(".invitation .actions button").nth(idx).click();
      assert.match(
        await p.locator("dialog[open]").innerText(),
        idx ? /선배님들께/ : /학우 여러분께/,
      );
      await p.locator("dialog[open] button").click();
    }
    const hearts = p.locator("nav a[href='/#hearts']");
    const dialog = p.getByRole("dialog", {
      name: "선후배가 나눈 마음",
      exact: true,
    });
    await hearts.click();
    await dialog.locator(".conversations .entry").first().waitFor();
    await dialog.getByRole("button", { name: "다음", exact: true }).click();
    await dialog.getByRole("button", { name: "전체 보기 닫기" }).click();
    await p.waitForURL(origin + "/");
    await p.locator('nav a[href="/stories"]').click();
    await p.locator("#album").waitFor();
    assert.equal(await p.locator("#album .view-all").count(), 0);
    await hearts.click();
    await dialog.waitFor();
    await p.keyboard.press("Escape");
    await p.waitForURL(origin + "/");
    if (!live) {
      state = "expired";
      await p.goto("about:blank");
      await p.goto(origin + "/#hearts");
      await dialog.getByText(/공개 기간이 종료/).waitFor();
      assert.equal(await p.locator("#guestbook").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(
      live ? "Live" : "Simulated",
      mobile ? "Mobile" : "Desktop",
      "passed",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
