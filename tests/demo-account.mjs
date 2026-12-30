import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 5193, strictPort: true },
});
if (server.config.env.VITE_API_URL) throw Error("Local demo only");
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  p.setDefaultTimeout(7000);
  const writes = [];
  p.on("request", (req) => {
    if (req.url().endsWith("/api") && req.postDataJSON().op !== "summary")
      writes.push(req.postDataJSON().op);
  });
  await p.goto("http://127.0.0.1:5193/demo-account", { timeout: 30000 });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = async (name) => {
    await button(name).click();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name,
    );
  };
  const number = p.getByLabel("계좌번호", { exact: true });
  await p.getByText("0001234567", { exact: true }).waitFor();
  await p.screenshot({ path: "/tmp/ku-demo-account.png", fullPage: true });
  await click("계좌 수정 요청");
  await p.getByLabel("계좌번호 오류").check();
  assert(await button("수정 요청 보내기").isDisabled());
  await click("취소");
  assert.equal(await p.getByText("수정된 수령 계좌").count(), 0);
  await click("계좌 수정 요청");
  await p.getByLabel("계좌번호 오류").check();
  await p.getByLabel(/아직 송금하지/).check();
  await click("수정 요청 보내기");
  assert.equal(await p.getByText("0001234567").count(), 0);
  assert.equal(await button("송금 완료 표시").count(), 0);
  await click("신청자 화면으로");
  await p.getByText("사유 · 계좌번호 오류").waitFor();
  await click("계좌 정보 수정하기");
  assert(await button("계좌 확인하기").isDisabled());
  await number.fill("001");
  assert(await button("계좌 확인하기").isDisabled());
  await click("예시 채우기");
  await click("계좌 확인하기");
  await click("확인 후 수정하기");
  await click("후원자 화면으로");
  assert.equal(await button("송금 완료 표시").count(), 0);
  await click("수정된 계좌 확인하기");
  await p.getByText("0007654321").waitFor();
  assert.equal(await p.getByText("0001234567").count(), 0);
  await click("송금 완료 표시");
  const modal = p.getByRole("dialog", { name: "송금 완료 확인" });
  await modal.getByText("13,000원").waitFor();
  await p.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await p.getByText("0007654321").waitFor();
  await click("송금 완료 표시");
  await click("가상 송금 완료");
  assert.equal(await p.getByText("0007654321").count(), 0);
  await click("처음부터");
  await p.setViewportSize({ width: 320, height: 710 });
  await click("계좌 확인하기");
  await click("다시 수정하기");
  await number.fill("00123456");
  await click("계좌 확인하기");
  await click("확인 후 신청하기");
  await click("계좌 정보 수정하기");
  await number.fill("00123457");
  await click("계좌 확인하기");
  await click("확인 후 수정하기");
  await click("후원자 화면으로");
  await click("후원하기");
  await click("신청자 화면");
  assert.equal(await button("계좌 정보 수정하기").count(), 0);
  await click("후원자 화면으로");
  await click("계좌 확인하기");
  await p.getByText("00123457").waitFor();
  assert.deepEqual(writes, []);
  console.log(
    "Demo account correction, role gates, confirmation, restart, mobile layout, and isolation OK",
  );
} finally {
  await browser?.close();
  await server.close();
}
