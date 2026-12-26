import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5191, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const url = "http://127.0.0.1:5191";
  async function page(width) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.on("pageerror", (e) => console.log("error", e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url());
    });
    p.on("dialog", (d) => d.accept());
    p.setDefaultTimeout(8000);
    await p.goto(url);
    await p.getByText("교통비 지원 현황").waitFor();
    await p.getByText("인증 완료", { exact: true }).waitFor();
    assert.deepEqual(
      await p.locator(".verified-counts span").allTextContents(),
      ["재학생 99명", "졸업생 2명"],
    );
    await p.evaluate(() => document.fonts.ready);
    await p.locator(".brand img").evaluate((img) => img.decode());
    assert.equal(
      await p.locator(".brand img").getAttribute("src"),
      "/korea-university.png",
    );
    const poster = p.getByRole("button", { name: "학생총회 포스터 크게 보기" });
    assert.equal(
      await poster.locator("img").evaluate((img) => img.naturalWidth),
      1280,
    );
    await poster.click();
    const enlarged = p.getByRole("dialog", {
      name: "고려대학교 세종캠퍼스 학생총회 포스터",
    });
    await enlarged.waitFor();
    await p.keyboard.press("Escape");
    await enlarged.waitFor({ state: "hidden" });
    await p.screenshot({ path: "/tmp/ku" + width + ".png" });
    const lists = p.locator(".ledger + .home-lists");
    const waiting = lists.getByRole("region", { name: "매칭 대기" });
    const completed = lists.getByRole("region", { name: "지원 완료" });
    assert.equal(await waiting.getByRole("listitem").count(), 5);
    assert.equal(await completed.getByRole("listitem").count(), 0);
    assert.match(await waiting.innerText(), /#096/);
    assert.match(await waiting.getByRole("heading").innerText(), /12건/);
    assert.match(await completed.getByRole("heading").innerText(), /84건/);
    const toggle = completed.getByRole("button", {
      name: /지원 완료 (펼치기|접기)/,
    });
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    for (const item of [
      completed.getByRole("heading"),
      completed.locator(".list-count"),
      toggle,
    ]) {
      assert.equal(
        await item.evaluate((el) => getComputedStyle(el).color),
        "rgb(0, 0, 0)",
      );
    }
    assert.equal(
      await waiting
        .getByRole("heading")
        .evaluate((el) => getComputedStyle(el).color),
      "rgb(121, 0, 25)",
    );
    const first = await waiting.boundingBox(),
      second = await completed.boundingBox();
    assert(
      width < 780 ? first.y + first.height <= second.y : first.y === second.y,
    );
    await lists.screenshot({ path: "/tmp/ku-lists-" + width + ".png" });
    await waiting.getByRole("button", { name: "매칭 대기 더 보기" }).click();
    assert.equal(await waiting.getByRole("listitem").count(), 10);
    assert.match(await waiting.getByRole("heading").innerText(), /12건/);
    assert.equal(await completed.getByRole("listitem").count(), 0);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(await completed.getByRole("listitem").count(), 5);
    assert.match(await completed.innerText(), /#084/);
    await completed.getByRole("button", { name: "지원 완료 더 보기" }).click();
    assert.equal(await completed.getByRole("listitem").count(), 10);
    await toggle.click();
    assert.equal(await completed.getByRole("listitem").count(), 0);
    assert.equal(await waiting.getByRole("listitem").count(), 10);
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    return p;
  }
  const [s, a, d, wide] = await Promise.all([360, 390, 430, 1200].map(page));
  // Check the home gallery independently of elapsed time in the rest of the suite.
  const gallery = await browser.newPage({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  });
  gallery.setDefaultTimeout(5000);
  await gallery.clock.install();
  await gallery.goto(url);
  const activePrint = (name) =>
    gallery.getByRole("button", { name, exact: true, pressed: true }).waitFor();
  const galleryButton = (name) =>
    gallery.getByRole("button", { name, exact: true });
  await activePrint("포스터");
  await gallery.clock.fastForward(5100);
  await activePrint("피켓 앞면");
  await gallery.clock.fastForward(5100);
  await activePrint("피켓 뒷면");
  await gallery.clock.fastForward(7000);
  await activePrint("피켓 뒷면");
  await gallery.clock.fastForward(3100);
  await activePrint("포스터");
  await galleryButton("자동 넘김 일시정지").click();
  await gallery.clock.fastForward(11000);
  await activePrint("포스터");
  await galleryButton("자동 넘김 재생").click();
  await gallery.clock.fastForward(5100);
  await activePrint("피켓 앞면");
  await galleryButton("학생총회 피켓 앞면 크게 보기").tap();
  await gallery.clock.fastForward(11000);
  const zoom = gallery.getByRole("dialog");
  await zoom.getByText(/피켓 앞면/).waitFor();
  await zoom.getByRole("button", { name: "다음" }).click();
  await zoom.getByText(/피켓 뒷면/).waitFor();
  await gallery.keyboard.press("Escape");
  await zoom.waitFor({ state: "hidden" });
  await gallery.emulateMedia({ reducedMotion: "reduce" });
  await galleryButton("자동 넘김 재생").waitFor();
  await gallery.clock.fastForward(11000);
  await activePrint("피켓 뒷면");
  await galleryButton("다음 이미지").click();
  await activePrint("포스터");
  assert(await gallery.evaluate(() => document.body.scrollWidth <= innerWidth));
  await gallery.close();
  console.log("home gallery autoplay, pause, zoom and reduced motion OK");
  // A signed-in home also gets the public lists, without exposing reservation controls to students.
  const home = await browser.newPage({ viewport: { width: 390, height: 844 } });
  home.setDefaultTimeout(8000);
  await home.addInitScript(() => (sessionStorage.actor = "s1"));
  await home.route("**/api", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    delete json.publicLists;
    json.intake = json.booking = false;
    await route.fulfill({ response, json });
  });
  await home.goto(url);
  await home.getByText("사전등록 중", { exact: true }).waitFor();
  assert.equal(await home.locator(".home-lists").count(), 0);
  await home.unroute("**/api");
  await home.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await home.getByRole("region", { name: "매칭 대기" }).waitFor();
  await home.reload();
  await home.getByRole("region", { name: "지원 완료" }).waitFor();
  assert.equal(await home.locator(".home-lists .sponsor").count(), 0);
  await home.close();
  async function checkKupidExample(page) {
    await page.getByText(/얼굴 사진은 가리셔도 무방합니다/).waitFor();
    const open = page.getByRole("button", { name: "학적정보 예시 크게 보기" });
    const dialog = page.getByRole("dialog", {
      name: "KUPID 학적정보 캡처 예시",
    });
    assert.equal(await open.getAttribute("type"), "button");
    const image = open.locator("img");
    await image.evaluate((img) => img.decode());
    assert.deepEqual(
      await image.evaluate((img) => [img.naturalWidth, img.naturalHeight]),
      [1044, 1434],
    );
    await open.click();
    await dialog.waitFor();
    const box = await dialog.locator("img").boundingBox();
    assert(box.width > (await image.boundingBox()).width);
    assert(box.y >= 0 && box.y + box.height <= page.viewportSize().height + 1);
    await dialog.getByRole("button", { name: "닫기" }).click();
    await dialog.waitFor({ state: "hidden" });
    await open.click();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  const click = (p, t) => p.getByText(t, { exact: true }).first().click();
  // Render the production menus while keeping authentication and data local.
  const menu = await browser.newPage({ viewport: { width: 390, height: 844 } });
  menu.setDefaultTimeout(8000);
  await menu.route("**/src/api.ts", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
        export * from "/src/api.ts?fixture";
        import { switchUser } from "/src/api.ts?fixture";
        export const demo = false;
        export const account = async (_, email) => switchUser(email.split("@")[0]);
      `,
    }),
  );
  const adminLinks = menu.locator(
    'a[href="/admin"], a[href="/login?next=admin"]',
  );
  await menu.goto(url);
  await menu.getByText("교통비 지원 현황").waitFor();
  assert.equal(await menu.locator("figure a").count(), 0);
  assert.equal(
    await menu
      .getByRole("link", { name: "카카오톡 문의" })
      .getAttribute("href"),
    "https://open.kakao.com/o/seztCR2i",
  );
  await menu.goto(url + "/login");
  await menu.getByText("비밀번호 재설정").waitFor();
  await menu.locator(".switch").click();
  await menu.getByText("회원가입", { exact: true }).first().waitFor();
  assert.equal(await adminLinks.count(), 0);
  const login = async (id) => {
    await menu.locator("input[type=email]").fill(id + "@example.org");
    await menu.locator("input[type=password]").fill("mock-only");
    await menu.locator("form button.primary").click();
  };
  let challenge = true;
  let enabled = true;
  await menu.route("**/api", async (route) => {
    const { who, op } = route.request().postDataJSON();
    if (op === "me" && (who === "denied" || (who === "op" && challenge)))
      return route.fulfill({
        status: 403,
        json: {
          error:
            who === "op" && challenge === true ? "ADMIN_FACTOR_REQUIRED" : 403,
        },
      });
    if (who === "op" && op === "scanSwitch") {
      enabled = route.request().postDataJSON().b.enabled;
      return route.fulfill({ json: {} });
    }
    if (who === "op" && op === "me") {
      const response = await route.fetch();
      const data = await response.json();
      data.serverOCR = {
        enabled,
        attempts: 2,
        limit: 6000,
        approved: 1,
        last_seen: new Date().toISOString(),
        stop_at: new Date(Date.now() + 86400000).toISOString(),
        issues: {},
      };
      return route.fulfill({ json: data });
    }
    return route.continue();
  });
  for (const entry of ["/login", "/admin"]) {
    await menu.evaluate(() => sessionStorage.clear());
    await menu.goto(url + entry);
    if (entry === "/admin")
      await menu.locator('a[href="/login?next=admin"]').click();
    await login("op");
    await menu.getByLabel("관리자 추가 인증").fill("mock-factor");
    assert.equal(menu.url(), url + "/admin");
    assert.equal(await menu.getByRole("alert").count(), 0);
    assert.equal(await menu.getByText("역할 등록").count(), 0);
    challenge = "invalid";
    await click(menu, "인증");
    await menu.getByRole("alert").waitFor();
    assert.equal(await adminLinks.count(), 0);
    await menu.getByLabel("관리자 추가 인증").fill("valid-mock-factor");
    challenge = false;
    await click(menu, "인증");
    await menu.locator('nav a[href="/admin"]').waitFor();
    await menu.getByText("서버 자동 심사 중지", { exact: true }).click();
    await menu.getByText("서버 자동 심사 시작", { exact: true }).waitFor();
    assert.equal(enabled, false);
    menu.once("dialog", (d) => d.accept());
    await menu.getByText("서버 자동 심사 시작", { exact: true }).click();
    await menu.getByText("서버 자동 심사 중지", { exact: true }).waitFor();
    challenge = true;
    await menu.reload();
    await menu.getByLabel("관리자 추가 인증").waitFor();
  }
  await menu.evaluate(() => sessionStorage.clear());
  await menu.goto(url + "/login");
  await login("denied");
  await menu.getByRole("alert").waitFor();
  assert.equal(menu.url(), url + "/login");
  for (const id of ["s1", "d1"]) {
    await menu.evaluate(() => sessionStorage.clear());
    await menu.goto(url + "/login");
    await login(id);
    await menu.waitForURL(url + (id === "s1" ? "/my" : "/sponsorships"));
    await menu.locator(".switch").click();
    await menu.getByText("로그아웃").waitFor();
    assert.equal(await adminLinks.count(), 0);
  }
  await menu.close();
  console.log("public menus and direct admin entry OK");
  for (const [p, x] of [
    [s, "학생 A"],
    [a, "관리자"],
    [d, "동문 A"],
  ]) {
    await p.locator(".switch").click();
    await click(p, x);
  }
  const refresh = (p) => p.getByLabel("새로고침").click();
  await s.getByLabel(/개인정보 처리 안내를 확인하고/).check();
  const agreement = s.getByLabel(/실제 이용한 교통비만 신청/);
  assert(await agreement.evaluate((el) => el.validity.valueMissing));
  await agreement.check();
  await click(s, "귀가");
  assert(!(await agreement.isChecked()));
  await click(s, "오는 길");
  await agreement.check();
  await s
    .locator(".refund-terms")
    .screenshot({ path: "/tmp/ku-refund-student.png" });
  await s
    .locator(".receipt-guide")
    .getByText(/실제 탑승일 12월 26일~28일/)
    .waitFor();
  await s
    .locator(".receipt-guide")
    .screenshot({ path: "/tmp/ku-travel-guide.png" });
  await s.getByLabel(/후배의 한마디/).fill("후원해 주셔서 감사합니다!");
  await click(s, "교통비 신청하기");
  await s.getByText("매칭 대기", { exact: true }).waitFor();
  await refresh(a);
  const reportRow = a.locator("section").filter({ hasText: "15,300원" });
  assert.equal(await reportRow.count(), 0);
  await refresh(d);
  const offer = d.locator("section").filter({ hasText: "15,300원" });
  await offer.getByText(/후원해 주셔서 감사합니다/).waitFor();
  await offer.getByText(/26학번/).waitFor();
  for (const label of ["현장 사진", "영수증 1", "영수증 2"]) {
    await offer.getByText(label + " 보기").click();
    await offer.getByText("시연용 " + label, { exact: false }).waitFor();
  }
  await offer.getByText("신고하기").click();
  await offer
    .getByText(/결제일 2026-12-23 20:05/)
    .first()
    .waitFor();
  await offer.getByLabel(/실제 이용일이 12월 26~28일을 벗어나요/).check();
  assert(await offer.getByText("신고 접수").isEnabled());
  await offer.getByLabel(/상세 내용/).fill("신고 테스트");
  await offer.getByText("신고 접수").click();
  await offer.waitFor({ state: "hidden" });
  await refresh(a);
  await reportRow.getByText(/신고 테스트/).waitFor();
  await reportRow.getByText(/실제 이용일이 12월 26~28일을 벗어나요/).waitFor();
  await reportRow.getByText("신고 기각").click();
  await reportRow.waitFor({ state: "hidden" });
  await refresh(d);
  await offer.getByText("후원하기", { exact: true }).click();
  assert.equal(await offer.locator("input[type=checkbox]").count(), 0);
  await offer.getByLabel(/선배의 한마디/).fill("조심히 다녀오세요!");
  await offer.screenshot({ path: "/tmp/ku-alumni.png" });
  await offer.getByText("후원 예약하기").click();
  await d.getByText("학생 동의 대기 중").waitFor();
  await refresh(s);
  await s.getByText(/조심히 다녀오세요/).waitFor();
  await click(s, "이 동문에게 계좌 제공 동의");
  await s.getByText("동의 철회").waitFor();
  await refresh(d);
  await click(d, "계좌 확인하기");
  await d.getByText(/DEMO-ONLY/).waitFor();
  await click(d, "송금 완료 표시");
  await d.getByText("송금 표시 완료").waitFor();
  await refresh(s);
  await click(s, "수령 확인");
  await s.getByText("수령 완료").waitFor();
  await refresh(a);
  await a.getByText("운영 통계", { exact: true }).waitFor();
  const stat = (label) =>
    a.locator("dl > div").filter({ hasText: label }).locator("dd");
  const members = parseInt(await stat("역할 등록 회원").innerText(), 10);
  assert.equal(
    await stat("Firebase 일반 계정").innerText(),
    members + 1 + "개",
  );
  const save = a.waitForEvent("download");
  await click(a, "엑셀 다운로드");
  const report = await save;
  assert(report.suggestedFilename().endsWith(".xlsx"));
  await report.saveAs("/tmp/ku-operating-test.xlsx");
  await wide.reload();
  await wide.locator(".ledger").getByText("85건").waitFor();
  await wide.getByRole("heading", { name: /지원 완료.*85건/ }).waitFor();
  await wide.getByLabel("지원 완료 펼치기").click();
  await wide.getByText(/조심히 다녀오세요/).waitFor();
  console.log("three sessions, mobile & desktop OK");
  await s.locator(".switch").click();
  await click(s, "학생 B · 미인증");
  {
    const title = "학적 증빙";
    await s.getByText(title, { exact: true }).waitFor();
    await checkKupidExample(s);
    const consent = s.getByRole("checkbox", {
      name: "개인정보 처리 전체 동의",
    });
    await s
      .locator("form")
      .getByRole("link", { name: "개인정보 처리 안내" })
      .click();
    const policy = s.getByRole("dialog", { name: "개인정보 처리 안내" });
    await policy
      .getByRole("heading", { name: /Google Cloud Vision/ })
      .waitFor();
    await policy.getByRole("button", { name: "닫기", exact: true }).click();
    assert(!(await consent.isChecked()));
    await consent.check();
    await click(s, "심사 요청하기");
    await s.getByText("심사 대기 중").waitFor();
    await refresh(a);
    const review = a.locator("section").filter({
      hasText: "학번 입력됨",
    });
    {
      const filter = a.getByLabel("검토 목록 필터");
      await review.getByText(/재학생 인증 · #/).waitFor();
      await filter.selectOption({ label: "졸업생 인증" });
      assert.equal(await review.count(), 0);
      await filter.selectOption({ label: "재학생 인증" });
      await review.getByText(/재학생 인증 · #/).waitFor();
      await filter.selectOption({ label: "전체" });
      assert(await review.getByText("승인", { exact: true }).isDisabled());
      await a.route("**/api", async (route) => {
        const body = route.request().postDataJSON();
        if (body.op === "file" && body.b.showSubmittedNumber)
          return route.fulfill({ json: { submittedNumber: "2026123456" } });
        return route.continue();
      });
      await review.getByText("증빙 1", { exact: true }).click();
      await a.getByText("신청자가 입력한 학번 · 2026123456").waitFor();
      await click(a, "닫기");
      assert.equal(
        await a.getByText("신청자가 입력한 학번 · 2026123456").count(),
        0,
      );
      await a.unroute("**/api");
      await review.getByText(/증빙 1/).click();
      await a.getByText(/입력한 학번을 표시할 수 없습니다/).waitFor();
      await click(a, "닫기");
      assert.equal(await review.locator("input").count(), 0);
      await review.getByText(/입력한 학번으로 즉시 승인됩니다/).waitFor();
      assert(await review.getByText("승인", { exact: true }).isEnabled());
      // An OCR mismatch still allows an explicit decision on the viewed file.
      await a.route("**/api", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        for (const q of json.queue || [])
          if (q.kind === "verify" && q.details.role === "student")
            q.details.idMatched = false;
        await route.fulfill({ response, json });
      });
      await refresh(a);
      await review.getByText(/학번이 일치하지 않습니다/).waitFor();
      assert.equal(await review.locator("input").count(), 0);
      await a.unroute("**/api");
      const dialogs = [];
      const track = (dialog) => dialogs.push(dialog.type());
      a.on("dialog", track);
      const sent = a.waitForRequest(
        (req) =>
          req.url() === url + "/api" &&
          req.method() === "POST" &&
          req.postDataJSON().op === "review",
      );
      await review.getByText("승인", { exact: true }).click();
      const { b } = (await sent).postDataJSON();
      a.off("dialog", track);
      assert.deepEqual(dialogs, []);
      assert.equal(b.approve, true);
      assert.equal(b.kupidReviewed, true);
      assert.match(b.obj, /^[0-9a-f-]{36}$/);
      assert.equal(b.numberAbsent, undefined);
      assert.equal(b.checkNumber, undefined);
    }
    await review.waitFor({ state: "hidden" });
    await refresh(s);
    await click(s, "계속하기");
  }
  await s.getByRole("heading", { name: "이동 방향" }).waitFor();
  await wide.goto(url + "/admin");
  await wide.locator('a[href="/login?next=admin"]').click();
  await wide.getByText("관리자 로그인", { exact: true }).first().waitFor();
  await wide.goto(url + "/login");
  const passwordInput = wide.locator("input[type=password]");
  assert.equal(await passwordInput.getAttribute("minlength"), null);
  assert.equal(
    await wide.getByText("비밀번호 재설정").getAttribute("type"),
    "button",
  );
  await wide.goto(url + "/guide");
  await wide.getByText(/고려대학교 재학생은 @korea/).waitFor();
  await wide.getByText("KUPID → 학사행정 → 학적 → 학적정보").waitFor();
  await wide.getByText(/고려대학교 학부생만/).waitFor();
  await wide.getByText(/주민등록번호와 계좌번호가 필요하지 않습니다/).waitFor();
  const guide = wide.locator(".guide");
  assert.equal(await guide.locator(".step").count(), 4);
  await guide.locator(".guide-dates").getByText("12월 26일~28일").waitFor();
  await guide
    .getByText(/26일에 세종에 와서 27일 총회에 참석해도 왕복/)
    .waitFor();
  const tickets = guide
    .locator(".receipt-guide dl > div")
    .filter({ hasText: "기차 · 고속버스 · 비행기" });
  await tickets.getByText(/실제 탑승일 12월 26일~28일/).waitFor();
  await guide.getByText("12월 23일 오후 8시").waitFor();
  assert(!(await guide.locator(".refund-terms").isVisible()));
  await guide.locator("summary").click();
  await guide.locator(".refund-terms").waitFor();
  await checkKupidExample(wide);
  await click(wide, "졸업생");
  await wide.getByText(/고려대학교 졸업증명서 한 장/).waitFor();
  assert.equal(await guide.locator(".step").count(), 3);
  assert.equal(await guide.locator(".receipt-guide").count(), 0);
  await guide.getByText(/기차·고속버스·비행기도 실제 탑승일/).waitFor();
  assert(!(await guide.locator(".refund-terms").isVisible()));
  await guide
    .getByText(/15분 안에/)
    .first()
    .waitFor();
  assert.equal(
    await wide.locator('img[src="/kupid-example-masked.png"]').count(),
    0,
  );
  await click(wide, "재학생");
  await wide.goto(url + "/signup");
  await wide.getByText(/고려대학교 재학생은 @korea/).waitFor();
  await wide.locator("input[type=email]").fill("demo@korea.ac.kr");
  await passwordInput.fill("mock-only-pass!");
  await click(wide, "가입하고 이메일 인증");
  assert(
    await wide
      .locator(".agree input")
      .evaluate((el) => el.validity.valueMissing),
  );
  await wide.locator(".agree input").check();
  await passwordInput.fill("mock-only-pass");
  await click(wide, "가입하고 이메일 인증");
  assert.equal(
    await passwordInput.evaluate((el) => el.validity.tooShort),
    true,
  );
  await passwordInput.fill("mock-only-pass!");
  await wide.locator("input[type=email]").fill("demo@korea.ac.kr.example.org");
  await click(wide, "가입하고 이메일 인증");
  await wide
    .getByRole("alert")
    .filter({ hasText: /고려대학교 재학생은 @korea/ })
    .waitFor();
  await click(wide, "졸업생");
  await wide.locator("input[type=email]").fill("demo@example.org");
  await click(wide, "가입하고 이메일 인증");
  await click(wide, "가상 인증 완료");
  await wide.getByText("졸업 증빙", { exact: true }).waitFor();
  const method = wide.getByLabel("졸업 인증 방법");
  assert.equal(await method.inputValue(), "kupid");
  await wide.getByText(/‘졸업’이 표시된 학사과정/).waitFor();
  await wide.getByLabel("학번", { exact: true }).fill("2016123456");
  await method.selectOption("certificate");
  assert.equal(await wide.getByLabel(/학번|입학 연도/).count(), 0);
  await method.selectOption("kupid");
  assert.equal(await wide.getByLabel("학번", { exact: true }).inputValue(), "");
  await method.selectOption("certificate");
  await wide.getByRole("button", { name: "필수만 동의" }).click();
  assert(
    await wide.getByRole("checkbox", { name: /필수 항목에만/ }).isChecked(),
  );
  await click(wide, "심사 요청하기");
  await wide.getByText("심사 대기 중").waitFor();
  await refresh(a);
  const alumniCard = a
    .locator("section")
    .filter({ hasText: /졸업생 인증 · #/ })
    .filter({ hasText: "김가상" });
  await a.getByLabel("검토 목록 필터").selectOption({ label: "졸업생 인증" });
  const approveAlumni = alumniCard.getByText("승인", { exact: true });
  await approveAlumni.waitFor();
  assert.equal(await approveAlumni.isDisabled(), true);
  await alumniCard.getByText("증빙 1", { exact: true }).click();
  await click(a, "닫기");
  const confirmations = [];
  const onDialog = (dialog) => confirmations.push(dialog.type());
  a.on("dialog", onDialog);
  await approveAlumni.click();
  a.off("dialog", onDialog);
  assert.deepEqual(confirmations, []);
  await alumniCard.waitFor({ state: "hidden" });
  await a.getByLabel("검토 목록 필터").selectOption({ label: "전체" });
  await refresh(wide);
  await click(wide, "계속하기");
  await wide.getByText("후원하기").first().waitFor();
  for (const p of [s, a, d, wide])
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("signup, gallery, identity and alumni review OK");
  await click(a, "데모 · 읽기 80% 잠금 체험");
  await a.getByText("보호 잠금", { exact: true }).waitFor();
  await refresh(s);
  await s.getByText("증빙 접수가 일시 중지되었습니다").waitFor();
  await a.reload();
  await a.getByText("보호 잠금", { exact: true }).waitFor();
  assert(await a.evaluate(() => document.body.scrollWidth <= innerWidth));
  await a.screenshot({ path: "/tmp/ku-quota.png", fullPage: true });
  await click(a, "85%까지 추가 사용 승인");
  await a.getByText("자동 차단 켜짐", { exact: true }).waitFor();
  await refresh(s);
  await s.getByRole("heading", { name: "이동 방향" }).waitFor();
  console.log("R2 lock, refresh and owner approval OK");
} finally {
  await browser.close();
  await server.close();
}
