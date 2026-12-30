import assert from "node:assert/strict";
import { createDemoServer, launchBrowser } from "./browser.mjs";
const origin = "http://127.0.0.1:5194";
const server = await createDemoServer({
  server: { host: "127.0.0.1", port: 5194, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL);
await server.listen();
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const rpc = async (who, op, b = {}) => {
    const res = await page.request.post(origin + "/api", {
      headers: { Origin: origin },
      data: { who, op, b },
    });
    assert.equal(res.status(), 200, who + " " + op);
    return res.json();
  };
  for (const [who, id] of [
    ["d1", 95],
    ["d2", 94],
  ]) {
    await rpc(
      who,
      "reserve",
      id === 94 ? { id, portion: 5000, remaining: 18000 } : { id },
    );
    const { rid } = (await rpc(who, "me")).rows.find((r) => r.id === id);
    const { accountVersion } = await rpc(who, "reveal", { id, rid });
    if (id === 94)
      await rpc(who, "requestAccountFix", {
        id,
        rid,
        accountVersion,
        reason: "number",
        unpaid: true,
      });
  }
  await page.addInitScript(() => (sessionStorage.actor = "op"));
  await page.route("**/api", async (route) => {
    if (route.request().postDataJSON().op !== "me") return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    for (const row of json.queue) {
      row.created = new Date(Date.now() - 45 * 60000).toISOString();
      if (row.id === 95)
        row.details.openedAt = new Date(Date.now() - 3 * 60000).toISOString();
    }
    await route.fulfill({ json });
  });
  const btn = (name) => page.getByRole("button", { name });
  const sending = page.locator('[data-transfer="sending"]');
  const fix = page.locator('[data-transfer="fix"]');
  const report = page.locator('[data-transfer="disputed"]');
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 870 });
    await page.goto(origin + "/admin", { timeout: 45000 });
    await btn(/검토 목록\s*0/).waitFor();
    assert.equal(await page.locator("[data-transfer]").count(), 0);
    await btn(/송금 현황\s*2/).click();
    await sending.getByText(/송금 진행 중 · #095/).waitFor();
    await sending.getByText("계좌 열람 후 3분 경과").waitFor();
    await fix.getByText(/계좌 수정 대기 · #094/).waitFor();
    await fix.getByText(/수정 요청 사유 · 계좌번호 오류/).waitFor();
    assert.match(await fix.innerText(), /총 18,000원 중 5,000원/);
    assert.equal(await page.locator(".dispute-info").count(), 0);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page
      .locator(".queue-switch")
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({
      path: "tmp/retro-ui/ku-transfer-" + width + ".png",
    });
    await btn(/계좌 수정 대기 1/).click();
    assert.equal(await sending.count(), 0);
    await btn(/송금 진행 중 1/).click();
    assert.equal(await fix.count(), 0);
    page.once("dialog", (d) => d.dismiss());
    await sending.getByRole("button", { name: "문제 발생 시 신고" }).click();
    assert.equal(
      (await rpc("op", "me")).queue.find((r) => r.id === 95).details.status,
      "REVEALED",
    );
    console.log("Transfer list OK", width);
  }
  page.once("dialog", (d) => d.accept());
  await sending.getByRole("button", { name: "문제 발생 시 신고" }).click();
  await report.getByText(/미입금·오류 신고 · #095/).waitFor();
  await report.getByText(/운영자 조치 필요/).waitFor();
  await report.getByText(/신고 후 1분 미만/).waitFor();
  await report.getByText(/d1@example.org/).waitFor();
  await page
    .getByLabel("검토 목록 필터")
    .selectOption({ label: "미입금·오류 신고" });
  assert.equal(await report.count(), 1);
  await btn(/송금 현황\s*1/).click();
  await fix.waitFor();
  assert.equal(await report.count(), 0);
  await btn(/검토 목록\s*1/).click();
  const checkPaid = async (width, id, partial, amount) => {
    await page.setViewportSize({ width, height: 870 });
    const row = report.filter({ hasText: "#0" + id });
    const paid = row.getByRole("button", {
      name: partial
        ? "입금 확인 · 해당 후원 완료"
        : "입금 확인 · 지원 완료 처리",
    });
    await paid.waitFor();
    assert.equal(
      await row.getByRole("button", { name: /미송금 확인/ }).count(),
      1,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    let message;
    page.once("dialog", async (d) => {
      message = d.message();
      await d.dismiss();
    });
    await paid.click();
    assert.match(message, new RegExp("#0" + id + " · 예약 #"));
    if (amount) assert.ok(message.includes(amount));
    assert.ok(
      (await rpc("op", "me")).queue.some(
        (q) => q.id === id && q.details.status === "DISPUTED",
      ),
    );
    const dialogs = [];
    const accept = async (d) => {
      dialogs.push(d.message());
      await d.accept();
    };
    page.on("dialog", accept);
    await paid.click();
    await row.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => !document.querySelector("fieldset:disabled"),
    );
    page.off("dialog", accept);
    assert.ok(
      dialogs.some((msg) => msg.includes("신고를 해제했습니다")),
      JSON.stringify(dialogs),
    );
    assert.ok(
      !(await rpc("op", "me")).queue.some(
        (q) => q.id === id && q.details.status === "DISPUTED",
      ),
    );
    console.log("Paid report confirmed", width, id);
  };
  await checkPaid(1280, 95, false);
  await btn(/송금 현황\s*1/).click();
  page.once("dialog", (d) => d.accept());
  await fix.getByRole("button", { name: "문제 발생 시 신고" }).click();
  await checkPaid(375, 94, true, "5,000원");
  const pending = (await rpc("d1", "offers")).rows.find((r) => r.id === 94);
  assert.equal(pending.amount, 13000);
  await rpc("d1", "reserve", { id: 94, portion: 4000, remaining: 13000 });
  const { rid } = (await rpc("d1", "me")).rows.find((r) => r.id === 94);
  const ref = { id: 94, rid };
  await rpc("d1", "reveal", ref);
  await rpc("d1", "sent", ref);
  await rpc("op", "dispute", ref);
  await btn("새로고침").click();
  await checkPaid(375, 94, true, "4,000원");
  assert.equal(
    (await rpc("d1", "offers")).rows.find((r) => r.id === 94).amount,
    9000,
  );
  assert.deepEqual(errors, []);
  console.log("Report and filters OK");
} finally {
  await browser.close();
  await server.close();
}
