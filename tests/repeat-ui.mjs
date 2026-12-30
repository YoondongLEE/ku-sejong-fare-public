import { createDemoServer, launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const server = await createDemoServer({
  server: { host: "127.0.0.1", port: 5196, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL, "local demo only");
await server.listen();
const browser = await launchBrowser();
try {
  const url = "http://127.0.0.1:5196";
  const page = await browser.newPage({ viewport: { width: 375, height: 850 } });
  await page.addInitScript(() => {
    sessionStorage.actor = "s1";
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const my = () => page.getByText("매칭 대기", { exact: true }).count();
  for (let i = 1; i <= 3; i++) {
    if (i === 3) await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url + "/request");
    await page.getByText(/같은 방향도 횟수 제한 없이/).waitFor();
    assert.ok(
      (await button("귀가").isEnabled()) &&
        (await button("오는 길").isEnabled()),
    );
    await button("귀가").click();
    await page.getByLabel(/후배의 한마디/).fill("교통편 " + i);
    for (const name of [
      /매칭된 후원자에게 계좌 정보/,
      /개인정보 처리 안내를 확인하고/,
      /실제 이용한 교통비만 신청/,
      /필수.*계좌 보관/,
    ])
      await page.getByLabel(name).check();
    await button("교통비 신청하기").click();
    await page.waitForURL(url + "/my");
    await page
      .getByText("교통편 " + i)
      .first()
      .waitFor();
    assert.equal(await my(), i);
    assert.equal(await page.getByText(/#\d+ · 귀가/).count(), i);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.goto(url + "/request?revise=9999");
  await page.getByText(/보완할 신청을 찾을 수 없습니다/).waitFor();
  assert.equal(await button("교통비 신청하기").count(), 0);
  assert.deepEqual(errors, []);
  console.log("same-direction x3, mobile/desktop, stale correction OK");
} finally {
  await browser.close();
  await server.close();
}
