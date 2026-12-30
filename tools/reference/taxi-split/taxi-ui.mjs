import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5194, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL, "local demo only");
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
const url = "http://127.0.0.1:5194";
const button = (p, name) => p.getByRole("button", { name, exact: true });
const errors = [];
async function page(actor, width = 375) {
  const p = await browser.newPage({ viewport: { width, height: 850 } });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  p.setDefaultTimeout(12000);
  await p.addInitScript((id) => {
    sessionStorage.actor = id;
  }, actor);
  await p.goto(url + (actor.startsWith("s") ? "/request" : "/fare"), {
    timeout: 40000,
  });
  return p;
}
async function fits(p) {
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
}
async function submit(p, label) {
  await p.getByLabel(/후배의 한마디/).fill(label);
  const apply = button(p, "내 몫 50,000원 신청하기");
  await p.getByLabel(/실제로 분담한/).check();
  await p.getByLabel(/매칭된 후원자에게 계좌 정보/).check();
  await p.getByLabel(/개인정보 처리 안내를 확인하고/).check();
  await p.getByLabel(/실제 이용한 교통비만 신청/).check();
  assert.ok(await apply.isDisabled());
  await p.getByLabel(/필수.*계좌 보관/).check();
  await apply.click();
  await p.waitForURL(url + "/my");
  await p.locator(".taxi-status").waitFor();
  await fits(p);
}
try {
  const a = await page("s1", 360);
  const taxiMenu = "택시비 나눠 신청하기";
  const roles = (p) => p.getByRole("group", { name: taxiMenu, exact: true });
  const join = (p) =>
    roles(p).getByRole("button", { name: /동승자.*코드로 참여/ });
  await button(a, taxiMenu).waitFor();
  assert.equal(await a.getByRole("button", { name: /코드로 참여/ }).count(), 0);
  await button(a, taxiMenu).click();
  assert.equal(
    await roles(a)
      .getByRole("button", { name: /결제자.*영수증 등록/ })
      .getAttribute("aria-pressed"),
    "true",
  );
  await join(a).click();
  await a.getByLabel("동승 참여 코드").waitFor();
  await button(a, "일반 신청").click();
  assert.equal(await roles(a).count(), 0);
  assert.equal(await a.getByLabel("동승 참여 코드").count(), 0);
  await button(a, taxiMenu).click();
  await button(a, "귀가").click();
  await a.getByLabel(/전체 택시비/).fill("150002");
  await a.getByText("50,002원", { exact: true }).first().waitFor();
  await a.getByLabel(/전체 택시비/).fill("150000");
  assert.equal(await a.locator("input[type=file]").count(), 2);
  await fits(a);
  await submit(a, "대표 신청");
  const code = await a.locator(".invite strong").innerText();
  assert.match(code, /^[A-F0-9]{4}(-[A-F0-9]{4}){2}$/);
  await a.locator(".taxi-status").screenshot({ path: "/tmp/ku-taxi-code.png" });
  for (const [actor, label, width] of [
    ["s3", "동승 첫째", 390],
    ["s4", "동승 둘째", 1280],
  ]) {
    const p = await page(actor, width);
    await button(p, taxiMenu).click();
    await join(p).click();
    await button(p, taxiMenu).click();
    assert.equal(await join(p).getAttribute("aria-pressed"), "true");
    const input = p.getByLabel("동승 참여 코드");
    await input.fill("000000000000");
    await button(p, "코드 확인").click();
    await p.getByText(/참여할 수 없습니다/).waitFor();
    await input.fill(code.toLowerCase());
    await button(p, "코드 확인").click();
    await p.getByText("세종캠퍼스 → 서울", { exact: true }).waitFor();
    assert.equal(await p.locator("input[type=file]").count(), 1);
    await fits(p);
    await submit(p, label);
    assert.equal(await p.locator(".invite").count(), 0);
  }
  await a.reload();
  await a.getByText(/신청 3명 · 매칭 대기 3명/).waitFor();
  assert.equal(await a.locator(".invite").count(), 0);
  for (const [actor, label] of [
    ["d1", "대표 신청"],
    ["d2", "동승 첫째"],
    ["d3", "동승 둘째"],
  ]) {
    const d = await page(actor);
    const card = d.locator("section").filter({ hasText: label });
    await button(card, "영수증 1 보기").click();
    await card.getByText(/시연용 영수증/).waitFor();
    await fits(d);
    if (actor === "d2")
      await card.screenshot({ path: "/tmp/ku-taxi-offer.png" });
    await button(card, "후원하기").click();
    await button(card, "계좌 확인하기").click();
    await button(card, "송금 완료 표시").click();
    const dialog = d.getByRole("dialog", { name: "송금 완료 확인" });
    assert.match(await dialog.innerText(), /50,000원/);
    assert.doesNotMatch(await dialog.innerText(), /150,000원/);
    await button(dialog, "가상 송금 완료").click();
    await card.getByText("지원 완료", { exact: true }).waitFor();
  }
  await a.reload();
  await a.getByText(/지원 완료 3명/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Taxi split mobile/desktop, private invite, three sponsors, individual totals OK",
  );
} finally {
  await browser.close();
  await server.close();
}
