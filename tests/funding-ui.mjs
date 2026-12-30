import assert from "node:assert/strict";
import { createDemoServer, launchBrowser } from "./browser.mjs";
const origin = "http://127.0.0.1:5196";
const server = await createDemoServer({
  server: { host: "127.0.0.1", port: 5196, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL);
await server.listen();
const browser = await launchBrowser();
try {
  for (const [actor, amount, width] of [
    ["d1", 5000, 375],
    ["d2", 13000, 1280],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      locale: "de-DE",
    });
    page.on("dialog", (d) => d.accept());
    page.setDefaultTimeout(15000);
    await page.addInitScript((a) => (sessionStorage.actor = a), actor);
    await page.goto(origin + "/fare?request=94", { timeout: 60000 });
    const row = page.locator("section").filter({ hasText: "#094" }).last();
    const input = row.getByLabel(/이번에 후원할 금액/);
    const reserve = row.getByRole("button", { name: "후원하기", exact: true });
    const full = actor === "d1" ? "18,000" : "13,000";
    assert.equal(await input.inputValue(), full);
    for (const bad of ["", "-50", "3.5", "1e3", "9999999999999999999"]) {
      await input.fill(bad);
      assert.ok(await reserve.isDisabled(), bad);
    }
    await input.fill("18001");
    assert.equal(await input.inputValue(), "18,001");
    assert.ok(await reserve.isDisabled());
    await input.fill("0");
    assert.ok(await reserve.isDisabled());
    await row.getByText("전액", { exact: true }).click();
    assert.equal(await input.inputValue(), full);
    await input.fill("1,234");
    await input.evaluate((el) => el.setSelectionRange(1, 1));
    await input.press("0");
    assert.equal(await input.inputValue(), "10,234");
    await input.press("Backspace");
    assert.equal(await input.inputValue(), "1,234");
    await input.fill("");
    await input.pressSequentially(String(amount));
    assert.equal(await input.inputValue(), amount.toLocaleString("ko-KR"));
    await row
      .getByText(new RegExp("예약 후 " + amount.toLocaleString("ko-KR") + "원"))
      .waitFor();
    if (actor === "d1")
      await row.locator(".fund").screenshot({ path: "/tmp/ku-won-fund.png" });
    await reserve.click();
    await page.waitForURL("**/sponsorships");
    await row.getByText("계좌 확인하기", { exact: true }).click();
    await row.getByText(/DEMO-ONLY/).waitFor();
    await row.getByText("송금 완료 표시", { exact: true }).click();
    await page
      .locator("dialog[open]")
      .getByText(amount.toLocaleString("ko-KR") + "원", { exact: true })
      .waitFor();
    await page.getByText("가상 송금 완료", { exact: true }).click();
    await row.getByText("지원 완료", { exact: true }).waitFor();
    console.log(actor, amount, "원 송금 확인");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
