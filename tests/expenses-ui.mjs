import { createDemoServer, launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const server = await createDemoServer({
  server: { host: "127.0.0.1", port: 5198, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL, "local demo only");
await server.listen();
const browser = await launchBrowser();
const url = "http://127.0.0.1:5198";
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
try {
  const student = await page("s1", 360);
  for (const [kind, date, width, total] of [
    ["식비", "2026-12-24", 360, "9,000원"],
    ["숙박비", "2026-12-29", 1280, "55,000원"],
  ]) {
    if (width > 400) await student.goto(url + "/request");
    await student.setViewportSize({ width, height: 850 });
    await button(student, "교통비").waitFor();
    await button(student, kind).click();
    const won = student.getByLabel(/본인 부담액 \(원\)/);
    assert.equal(await won.inputValue(), total.slice(0, -1));
    await won.fill("100000000");
    assert.ok(await won.evaluate((el) => !el.checkValidity()));
    await won.fill("99999999");
    assert.equal(await won.inputValue(), "99,999,999");
    assert.ok(await won.evaluate((el) => el.checkValidity()));
    assert.equal(
      await student.getByRole("button", { name: /코드로 참여/ }).count(),
      0,
    );
    assert.equal(await student.locator("input[type=file]").count(), 2);
    assert.equal(await student.getByLabel(/교통수단/).count(), 0);
    assert.equal(await button(student, "귀가").count(), 0);
    await student.getByText(kind + " 영수증 첨부").waitFor();
    const field = student.locator("input[type=date]");
    await field.fill(date);
    assert.ok(
      await field.evaluate((el) => el.checkValidity() && !el.min && !el.max),
    );
    await student.getByLabel(/후배의 한마디/).fill(kind + " 지원 테스트");
    const consent = student.getByLabel(/직접 부담한 .*만 신청/);
    await consent.check();
    await button(student, kind === "숙박비" ? "식비" : "숙박비").click();
    assert.ok(!(await consent.isChecked()));
    await button(student, kind).click();
    await field.fill(date);
    await fits(student);
    await student.getByLabel(/매칭된 후원자에게 계좌 정보/).check();
    await student.getByLabel(/개인정보 처리 안내를 확인하고/).check();
    await consent.check();
    const apply = button(student, kind + " 신청하기");
    assert.ok(await apply.isDisabled());
    await student.getByLabel(/필수.*계좌 보관/).check();
    await apply.click();
    await student.waitForURL(url + "/my");
    await student
      .getByText(kind + " 지원 테스트")
      .first()
      .waitFor();
    const donor = await page("d1", width);
    const card = donor
      .locator("section")
      .filter({ hasText: kind + " 지원 테스트" });
    await button(donor, "교통비").click();
    assert.equal(await card.count(), 0);
    await button(donor, kind).click();
    await card.getByText(new RegExp(date)).waitFor();
    await button(card, "신고하기").click();
    assert.equal(await card.getByText(/26~28일을 벗어나요/).count(), 0);
    await button(card, "신고 닫기").click();
    await button(card, "영수증 1 보기").click();
    await card.getByText(/시연용 영수증/).waitFor();
    await fits(donor);
    await button(card, "후원하기").click();
    await button(card, "계좌 확인하기").click();
    await button(card, "송금 완료 표시").click();
    const dialog = donor.getByRole("dialog", { name: "송금 완료 확인" });
    assert.ok((await dialog.innerText()).includes(total));
    await button(dialog, "가상 송금 완료").click();
    await card.getByText("지원 완료", { exact: true }).waitFor();
    await donor.close();
    console.log(kind, width, "신청·후원 필터·신고 사유·증빙·송금 완료 OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
