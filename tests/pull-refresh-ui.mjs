import assert from "node:assert/strict";
import { createDemoServer, launchBrowser } from "./browser.mjs";

const live = process.argv.includes("--live");
const server = live
  ? undefined
  : await createDemoServer({
      server: { host: "127.0.0.1", port: 5197, strictPort: true },
    });
if (server) {
  assert(!server.config.env.VITE_API_URL);
  await server.listen();
}
const url = live ? "https://ku-sejong-fare.pages.dev" : "http://127.0.0.1:5197";
const browser = await launchBrowser();
try {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/149.0.0.0 Mobile/15E148 Safari/604.1",
  });
  p.setDefaultTimeout(12000);
  const c = await p.context().newCDPSession(p);
  const errors = [];
  let requests = 0;
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (
      live
        ? r.url().endsWith("/fare/summary") && r.method() === "GET"
        : r.url() === url + "/api" && r.postDataJSON().op === "summary"
    )
      requests++;
  });
  const touch = (type, ...touchPoints) =>
    c.send("Input.dispatchTouchEvent", { type, touchPoints });
  const pull = async (dx, dy, finish = "touchEnd") => {
    await touch("touchStart", { x: 140, y: 186 });
    for (let i = 1; i <= 5; i++)
      await touch("touchMove", {
        x: 140 + (dx * i) / 5,
        y: 186 + (dy * i) / 5,
      });
    if (finish) await touch(finish);
  };
  const top = () => p.evaluate(() => window.scrollTo(0, 0));
  const nav = () =>
    p.locator("nav").evaluate((e) => e.getBoundingClientRect().top);
  const inset = (bottom) =>
    c.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { bottom, bottomMax: 34 },
    });
  await inset(34);
  await p.goto(url + "/", { waitUntil: "domcontentloaded" });
  await p.locator(".cover").waitFor();
  await p.locator(".album-title").waitFor();
  await p.evaluate(() => document.fonts.ready);
  const initial = await nav();
  const first = requests;
  assert(first > 0);
  assert.equal(initial, 844 - 65 - 1 - 34);
  // Desktop emulation cannot open the native iOS Chrome refresh UI.
  // Verify the page leaves the gesture and document scroll to the browser.
  async function checkNativeScroll() {
    await top();
    const before = requests;
    const config = await p.evaluate(() => {
      const root = document.scrollingElement;
      const app = document.querySelector("#app");
      return [
        root.tagName,
        getComputedStyle(root).overflowY,
        getComputedStyle(root).overscrollBehaviorY,
        getComputedStyle(app).overflowY,
        getComputedStyle(document.querySelector("nav")).position,
      ];
    });
    assert.deepEqual(config, ["HTML", "visible", "auto", "visible", "fixed"]);
    await p.evaluate(() => {
      window.moveEvents = [];
      window.addEventListener(
        "touchmove",
        (e) => window.moveEvents.push(e.defaultPrevented),
        { passive: true },
      );
    });
    await pull(2, 156, null);
    assert.equal(await p.locator(".pull-refresh").count(), 0);
    await touch("touchEnd");
    const moves = await p.evaluate(() => window.moveEvents);
    assert(moves.length > 0 && moves.every((canceled) => !canceled));
    assert.equal(requests, before);
    assert.equal(await nav(), initial);
    console.log(new URL(p.url()).pathname, "native gesture unblocked");
  }
  await checkNativeScroll();
  await p.evaluate(() => window.scrollTo(0, 440));
  assert.equal(await p.evaluate(() => window.scrollY), 440);
  assert.equal(await nav(), initial);
  await pull(0, 130);
  await p.waitForFunction(() => window.scrollY < 440);
  await top();
  await p.locator("button.switch").tap();
  await p.locator(".overlay").waitFor();
  assert.equal(
    await p.evaluate(
      () => getComputedStyle(document.documentElement).overflowY,
    ),
    "hidden",
  );
  await p.locator('.overlay [aria-label="닫기"]').tap();
  await p.locator(".overlay").waitFor({ state: "hidden" });
  for (const [i, path] of [
    "/guide",
    "/stories",
    "/my",
    ...((await p.locator("nav a[href='/fare']").count()) ? ["/fare"] : []),
    "/",
    "/guide",
  ].entries()) {
    await p.evaluate(() => window.scrollTo(0, 380));
    await inset([0, 17, 34][i % 3]);
    await p.locator('nav a[href="' + path + '"]').tap();
    await p.waitForURL(url + path);
    await p.waitForFunction(() => window.scrollY === 0);
    assert.equal(await nav(), initial);
  }
  console.log("Document scrolling, overlay, route reset and fixed menu OK");
  await p.waitForLoadState("networkidle");
  await checkNativeScroll();
  await p.getByRole("button", { name: "새로고침", exact: true }).tap();
  await p.locator('.refresh-button[data-state="success"]').waitFor();
  assert.deepEqual(errors, []);
  console.log("Button independent, no page errors");
} finally {
  await browser.close();
  await server?.close();
}
