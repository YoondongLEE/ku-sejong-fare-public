import { existsSync } from "node:fs";
const printsAvailable = [
  "sejong-assembly.jpg",
  "sejong-picket-front.png",
  "sejong-picket-back.png",
].every((file) => existsSync("public/" + file));
import { createDemoServer, launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const server = await createDemoServer({
  server: { host: "127.0.0.1", port: 5191, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL, "local demo only");
await server.listen();
const browser = await launchBrowser();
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
    await p.goto(url, { timeout: 30000 });
    await p.getByText("참석 비용 지원 현황").waitFor();
    await p.getByText("참여 현황", { exact: true }).waitFor();
    assert.equal(await p.locator(".actions + .participation").count(), 1);
    assert.deepEqual(
      await p.locator(".verified-counts span").allTextContents(),
      ["발걸음을 내디딘 후배 99명", "마음을 보탠 선배 3명"],
    );
    assert.deepEqual(await p.locator(".stats dt").allTextContents(), [
      "선배들의 온기",
      "응원의 손길",
      "손길을 기다리는 후배",
    ]);
    await p.evaluate(() => document.fonts.ready);
    await p.locator(".brand img").evaluate((img) => img.decode());
    assert.equal(
      await p.locator(".brand img").getAttribute("src"),
      "/korea-university.png",
    );
    await p.getByRole("img", { name: "고대의 기개와 세종의 지혜로" }).waitFor();
    if (printsAvailable) {
      await p.getByRole("button", { name: "포스터·피켓 보기" }).click();
      const enlarged = p.getByRole("dialog", {
        name: "고려대학교 세종캠퍼스 학생총회 포스터",
      });
      await enlarged.waitFor();
      assert.equal(
        await enlarged.locator("img").evaluate(async (img) => {
          await img.decode();
          return img.naturalWidth;
        }),
        1280,
      );
      await p.keyboard.press("Escape");
      await enlarged.waitFor({ state: "hidden" });
    } else
      assert.equal(
        await p.getByRole("button", { name: "포스터·피켓 보기" }).count(),
        0,
      );
    await p.screenshot({ path: "/tmp/ku" + width + ".png" });
    const lists = p.locator(".ledger + .home-lists");
    const waiting = lists.getByRole("region", { name: "매칭 대기" });
    const rides = lists.getByRole("region", { name: "카풀 모집" });
    assert.equal(await rides.locator("article").count(), 2);
    assert.match(await rides.innerText(), /서울역 15번 출구/);
    assert.equal(await rides.locator('a[href*="open.kakao.com"]').count(), 0);
    assert.equal(
      await rides.locator('a[href="/login?next=carpool"]').count(),
      2,
    );
    const completed = lists.getByRole("region", { name: "선후배가 나눈 마음" });
    assert.equal(await waiting.getByRole("listitem").count(), 5);
    assert.equal(await completed.getByRole("listitem").count(), 0);
    assert.match(await waiting.innerText(), /#096/);
    assert.match(await waiting.innerText(), /택시 3명/);
    assert.match(await waiting.getByRole("heading").innerText(), /12건/);
    assert.match(await completed.getByRole("heading").innerText(), /84건/);
    const toggle = completed.getByRole("button", {
      name: /선후배가 나눈 마음 (펼치기|접기)/,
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
    const middle = await rides.boundingBox();
    assert(
      width <= 1060
        ? first.y + first.height <= middle.y &&
            middle.y + middle.height <= second.y
        : first.x < middle.x &&
            middle.x < second.x &&
            first.y === middle.y &&
            middle.y === second.y,
    );
    await lists.screenshot({ path: "/tmp/ku-lists-" + width + ".png" });
    const dialog = p.getByRole("dialog");
    const prev = dialog.getByRole("button", { name: "이전", exact: true });
    const next = dialog.getByRole("button", { name: "다음", exact: true });
    const pageSelect = dialog.getByLabel("페이지 선택");
    const numbers = dialog.locator(".page-number");
    const active = numbers.and(dialog.locator('[aria-current="page"]'));
    const allWaiting = waiting.getByRole("button", {
      name: "매칭 대기 전체 보기",
    });
    const allCompleted = completed.getByRole("button", {
      name: "선후배가 나눈 마음 전체 보기",
    });
    await allWaiting.click();
    await p.getByRole("dialog", { name: "매칭 대기 전체 보기" }).waitFor();
    assert.equal(await dialog.getByRole("listitem").count(), 10);
    assert.equal(await dialog.getByText("신고하기").count(), 10);
    assert.deepEqual(await numbers.allTextContents(), ["1", "2"]);
    assert.equal(await active.innerText(), "1");
    assert(await prev.isDisabled());
    const footer = dialog.locator(".pagination");
    const footerY = (await footer.boundingBox()).y;
    await dialog.getByRole("listitem").last().scrollIntoViewIfNeeded();
    assert.equal((await footer.boundingBox()).y, footerY);
    await next.click();
    assert.equal(await dialog.getByRole("listitem").count(), 2);
    assert.match(await dialog.innerText(), /#086/);
    assert.equal(await pageSelect.inputValue(), "2");
    assert.equal(await active.innerText(), "2");
    assert(await next.isDisabled());
    await prev.click();
    assert.equal(
      await dialog.locator(".entries").evaluate((el) => el.scrollTop),
      0,
    );
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await waiting.getByRole("listitem").count(), 5);
    assert.equal(await completed.getByRole("listitem").count(), 0);
    await allCompleted.click();
    await p
      .getByRole("dialog", { name: "선후배가 나눈 마음", exact: true })
      .waitFor();
    assert.equal(await pageSelect.inputValue(), "1");
    assert.equal(await dialog.getByRole("listitem").count(), 10);
    assert.equal(await dialog.getByText("신고하기").count(), 0);
    assert.equal(await dialog.locator("a.entry").count(), 0);
    // Both single and split sponsorships end with one student reply.
    const threads = dialog.locator(".thread");
    for (const [index, speakers] of [
      [0, [false, true, false]],
      [1, [false, true, true, false]],
    ]) {
      const thread = threads.nth(index);
      assert.deepEqual(
        await thread
          .locator(".turn")
          .evaluateAll((turns) =>
            turns.map((turn) => turn.classList.contains("senior")),
          ),
        speakers,
      );
      assert.equal(
        await thread.locator(".byline").last().innerText(),
        "후배의 감사 인사",
      );
    }
    assert.equal(await threads.nth(2).locator(".bubble").count(), 0);
    assert.match(
      await threads.nth(2).innerText(),
      /익명의 선배님이 후원했습니다/,
    );
    assert(
      await dialog
        .locator(".entries")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.deepEqual(await numbers.allTextContents(), [
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
    assert(
      await dialog
        .locator(".page-controls button")
        .evaluateAll((buttons) =>
          buttons.every((b) => b.offsetWidth >= 43 && b.offsetHeight >= 44),
        ),
    );
    await dialog.getByRole("button", { name: "5페이지" }).click();
    assert.equal(await active.innerText(), "5");
    assert.equal(await pageSelect.inputValue(), "5");
    assert.deepEqual(await numbers.allTextContents(), [
      "3",
      "4",
      "5",
      "6",
      "7",
    ]);
    assert.match(await footer.innerText(), /41–50건/);
    await dialog.screenshot({
      path: "/tmp/ku-completed-pages-" + width + ".png",
    });
    await pageSelect.selectOption("9");
    assert.equal(await active.innerText(), "9");
    assert.deepEqual(await numbers.allTextContents(), [
      "5",
      "6",
      "7",
      "8",
      "9",
    ]);
    assert.equal(await dialog.getByRole("listitem").count(), 4);
    assert.match(await dialog.innerText(), /#001/);
    assert(await next.isDisabled());
    await dialog.getByRole("button", { name: "전체 보기 닫기" }).click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(await completed.getByRole("listitem").count(), 5);
    assert.match(await completed.innerText(), /#084/);
    await toggle.click();
    assert.equal(await completed.getByRole("listitem").count(), 0);
    assert.equal(await waiting.getByRole("listitem").count(), 5);
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    return p;
  }
  const [s, a, d, wide] = await Promise.all([360, 390, 430, 1200].map(page));
  const publicHome = "https://ku-sejong-fare.pages.dev/";
  for (const native of [true, false]) {
    const p = await browser.newPage({ viewport: { width: 320, height: 720 } });
    p.setDefaultTimeout(5000);
    await p.addInitScript((native) => {
      Object.defineProperty(navigator, "share", {
        value: native
          ? async ({ url }) => {
              window.shared = url;
            }
          : undefined,
      });
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (url) => {
            window.shared = url;
          },
        },
      });
    }, native);
    await p.goto(url + "/?test=private");
    const notice = p.getByRole("complementary", {
      name: "참석 비용 지원 공유 안내",
    });
    await notice.getByText("신청 마감 안내").waitFor();
    assert.match(await notice.innerText(), /기존 신청 건은 계속 후원/);
    assert.doesNotMatch(
      await notice.innerText(),
      /식비·숙박비|신청 횟수 제한|분할 후원/,
    );
    await notice
      .getByRole("button", { name: native ? "공유하기" : "링크 복사" })
      .click();
    assert.equal(await p.evaluate(() => window.shared), publicHome);
    if (!native) {
      await notice.getByText("복사 완료").waitFor();
      await p.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject();
      });
      await notice.getByRole("button", { name: "링크 복사" }).click();
      await notice.getByText(publicHome).waitFor();
    }
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.close();
  }
  console.log("public notice, share and copy fallback OK");
  // Carpool is shared by members without exposing links to guests.
  const ridePage = async (width, role) => {
    const p = await browser.newPage({ viewport: { width, height: 800 } });
    p.setDefaultTimeout(6000);
    p.on("dialog", (d) => d.accept());
    await p.goto(url);
    await p.locator('.compact a[href="/carpool"]').click();
    await p.getByText("서울역", { exact: true }).waitFor();
    assert.equal(await p.locator("article").count(), 2);
    assert.equal(
      await p.locator('article a[href*="open.kakao.com"]').count(),
      0,
    );
    assert.equal(await p.getByRole("button", { name: "글쓰기" }).count(), 0);
    await p.getByRole("link", { name: "로그인 후 오픈채팅" }).first().click();
    await p.waitForURL("**/login?next=carpool");
    await p.locator(".switch").click();
    await p.getByRole("button", { name: role, exact: true }).click();
    await p.getByText("서울역", { exact: true }).waitFor();
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.equal(
      await p
        .getByRole("button", { name: "글쓰기" })
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(121, 0, 25)",
    );
    await p.screenshot({
      path: "/tmp/ku-board-" + width + ".png",
      fullPage: true,
    });
    return p;
  };
  const writer = await ridePage(360, "학생 B · 미인증");
  const reader = await ridePage(930, "동문 B");
  // Keep the existing list on error, then let the user retry immediately.
  const reload = reader.getByRole("button", { name: "새로고침" });
  const feedback = reader.locator('main > [role="status"]');
  await reader.route("**/api", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await reload.click();
  assert.equal(await reload.getAttribute("aria-busy"), "true");
  assert(await reload.isDisabled());
  assert.equal(
    await reload
      .locator("svg")
      .evaluate((el) => getComputedStyle(el).animationName),
    "refresh-spin",
  );
  await feedback.getByText("새로고침 실패").waitFor({ state: "attached" });
  await reader.getByRole("alert").waitFor();
  assert(await reader.getByText("서울역", { exact: true }).isVisible());
  await reload.click();
  await feedback.getByText("새로고침 완료").waitFor({ state: "attached" });
  assert.equal(await reload.getAttribute("aria-busy"), "false");
  assert(await reload.isEnabled());
  assert.equal(await reader.getByRole("alert").count(), 0);
  await reader.locator('.refresh-button[data-state="idle"]').waitFor();
  const act = (name) =>
    writer.getByRole("button", { name, exact: true }).click();
  await act("글쓰기");
  await act("차를 구해요");
  await writer.getByLabel("출발지").fill("수원역");
  await writer.getByLabel("도착지").fill("조치원역");
  await writer
    .getByLabel(/출발 일시/)
    .fill(new Date(Date.now() + 10 * 3600000).toISOString().slice(0, 16));
  await writer.getByLabel(/탑승 인원/).selectOption("2");
  const input = writer.getByLabel("카카오톡 오픈채팅 링크");
  await input.fill("https://other.invalid/o/Example");
  await act("모집 글 올리기");
  await writer
    .getByRole("alert")
    .getByText(/초대 링크/)
    .waitFor();
  assert(await writer.evaluate(() => document.body.scrollWidth <= innerWidth));
  const chat = "https://open.kakao.com/o/Example";
  await input.fill(chat);
  await act("모집 글 올리기");
  await writer.getByText("모집 글을 올렸습니다.").waitFor();
  const post = (p) => p.locator("article").filter({ hasText: "수원역" });
  await post(writer).waitFor();
  await reader.getByLabel("새로고침").click();
  await post(reader).waitFor();
  assert.equal(await post(reader).getByRole("link").getAttribute("href"), chat);
  assert.equal(await post(reader).getByRole("button").count(), 0);
  await act("모집 마감");
  await post(writer).waitFor({ state: "hidden" });
  await reader.getByLabel("새로고침").click();
  await post(reader).waitFor({ state: "hidden" });
  await act("내 글 보기");
  await act("다시 모집");
  await post(writer).getByRole("link").waitFor();
  await act("삭제");
  await post(writer).waitFor({ state: "hidden" });
  await writer.close();
  await reader.close();
  console.log("carpool membership, posts, links, close, reopen and delete OK");
  // Check the home gallery independently of elapsed time in the rest of the suite.
  const gallery = await browser.newPage({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
  });
  gallery.setDefaultTimeout(5000);
  await gallery.clock.install();
  await gallery.goto(url);
  const galleryButton = (name) =>
    gallery.getByRole("button", { name, exact: true });
  const seal = gallery.locator("figure .seal");
  const inscription = gallery.locator("figure canvas");
  await inscription.waitFor();
  await gallery.clock.fastForward(6000);
  await seal.waitFor();
  const finalInk = await inscription.evaluate(
    (canvas) => canvas.toDataURL().length,
  );
  await galleryButton("다시 쓰기").click();
  await gallery.clock.fastForward(1500);
  assert(!(await seal.isVisible()));
  const firstLine = await inscription.evaluate(
    (canvas) => canvas.toDataURL().length,
  );
  assert(firstLine > 10000 && firstLine < finalInk);
  await gallery.clock.fastForward(5000);
  await seal.waitFor();
  assert.equal(
    await inscription.evaluate((canvas) => canvas.toDataURL().length),
    finalInk,
  );
  if (printsAvailable) {
    await galleryButton("포스터·피켓 보기").tap();
    const zoom = gallery.getByRole("dialog");
    const activePrint = (name) => zoom.getByText(new RegExp(name)).waitFor();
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
    await galleryButton("다음").click();
    await activePrint("피켓 뒷면");
    await gallery.emulateMedia({ reducedMotion: "reduce" });
    await galleryButton("자동 넘김 재생").waitFor();
    await gallery.clock.fastForward(11000);
    await activePrint("피켓 뒷면");
    await gallery.keyboard.press("ArrowRight");
    await activePrint("포스터");
    await gallery.keyboard.press("Escape");
    await zoom.waitFor({ state: "hidden" });
  } else await gallery.emulateMedia({ reducedMotion: "reduce" });
  await galleryButton("다시 쓰기").waitFor({ state: "detached" });
  assert.equal(await galleryButton("다시 쓰기").count(), 0);
  await gallery.reload();
  await seal.waitFor();
  assert(await gallery.evaluate(() => document.body.scrollWidth <= innerWidth));
  await gallery.close();
  console.log(
    "picket writing, replay, available gallery controls and reduced motion OK",
  );
  // Preview both roles without writing to the shared demo.
  const preview = await browser.newPage({
    viewport: { width: 360, height: 780 },
  });
  preview.setDefaultTimeout(6500);
  const calls = [];
  preview.on("request", (r) => {
    if (r.url() === url + "/api") calls.push(r.postDataJSON().op);
  });
  preview.on("dialog", (d) => d.accept());
  await preview.goto(url);
  await preview.locator(".switch").click();
  await preview
    .getByRole("link", { name: "회원가입 · 자격 인증 체험" })
    .click();
  const chooseStep = (name) =>
    preview.getByRole("button", { name, exact: true }).click();
  await preview.getByRole("heading", { name: "학적 증빙" }).waitFor();
  await chooseStep("처음부터");
  await preview.locator(".agree input").check();
  await chooseStep("가입하고 이메일 인증");
  await chooseStep("인증 확인");
  await preview.getByRole("heading", { name: "학적 증빙" }).waitFor();
  assert.equal(
    await preview.getByLabel("이름", { exact: true }).inputValue(),
    "",
  );
  const requiredConsent = preview.locator("form .agree input");
  const privacy = preview.getByRole("dialog", { name: "개인정보 처리 안내" });
  const openPrivacy = async () => {
    await preview
      .locator("form")
      .getByRole("link", { name: "개인정보 처리 안내" })
      .click();
    await privacy.waitFor();
    assert(await privacy.evaluate((el) => el.scrollWidth <= el.clientWidth));
  };
  assert.equal(await requiredConsent.count(), 1);
  assert(!(await requiredConsent.isChecked()));
  assert(await preview.getByText("심사 요청하기").isDisabled());
  await openPrivacy();
  await privacy.getByRole("heading", { name: /Google Cloud Vision/ }).waitFor();
  assert.equal(await privacy.getByRole("checkbox").count(), 0);
  assert.match(await privacy.innerText(), /국외에서 처리될 수 있습니다/);
  assert.doesNotMatch(
    await privacy.innerText(),
    /필수만 동의|추가 판독 \(선택\)/,
  );
  await chooseStep("닫기");
  assert(!(await requiredConsent.isChecked()));
  await chooseStep("가상 정보·증빙 채우기");
  await requiredConsent.check();
  await openPrivacy();
  await preview.keyboard.press("Escape");
  await privacy.waitFor({ state: "hidden" });
  assert(await requiredConsent.isChecked());
  const consentArea = preview.locator(".verification-consent");
  assert.equal(await consentArea.getByRole("button").count(), 0);
  assert.equal(
    await consentArea
      .getByRole("checkbox", { name: "개인정보 처리 전체 동의", exact: true })
      .count(),
    1,
  );
  assert.doesNotMatch(
    await consentArea.innerText(),
    /필수만 동의|선택|추가 판독/,
  );
  await requiredConsent.uncheck();
  await chooseStep("심사 요청하기");
  assert(await requiredConsent.evaluate((el) => el.validity.valueMissing));
  await requiredConsent.check();
  await chooseStep("가상 정보·증빙 다시 채우기");
  assert(!(await requiredConsent.isChecked()));
  assert(await preview.evaluate(() => document.body.scrollWidth <= innerWidth));
  await chooseStep("처음부터");
  await preview.getByRole("heading", { name: "참여 유형 선택" }).waitFor();
  await chooseStep("졸업생");
  assert.equal(
    await preview.getByText("역할 등록", { exact: true }).count(),
    0,
  );
  await preview.locator(".agree input").check();
  await chooseStep("가입하고 이메일 인증");
  await chooseStep("인증 메일 재발송");
  await preview.getByText(/재발송을 체험했습니다/).waitFor();
  await chooseStep("인증 확인");
  await preview.getByRole("heading", { name: "가입 완료" }).waitFor();
  assert.equal(
    await preview
      .getByText(/심사 대기|졸업 증빙|졸업 인증 방법|증빙 제출/)
      .count(),
    0,
  );
  await preview.goto(url + "/demo-verify?role=student&step=form");
  const submitPreview = async () => {
    await chooseStep("가상 정보·증빙 채우기");
    assert(!(await requiredConsent.isChecked()));
    await requiredConsent.check();
    await chooseStep("심사 요청하기");
    await preview.getByRole("heading", { name: "심사 대기 중" }).waitFor();
  };
  await submitPreview();
  await chooseStep("보완 요청 보기");
  await preview.getByText(/보완 요청 · 이름과 소속/).waitFor();
  await chooseStep("증빙 제출");
  await preview.getByRole("heading", { name: "학적 증빙" }).waitFor();
  await submitPreview();
  await chooseStep("승인 결과 보기");
  await preview.reload();
  await preview.getByRole("heading", { name: "인증 완료" }).waitFor();
  assert(await preview.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert(calls.every((op) => op === "summary"));
  await chooseStep("계속하기");
  await preview.getByRole("heading", { name: "이동 방향" }).waitFor();
  await preview.locator(".switch").click();
  await chooseStep("관리자");
  await preview.getByRole("link", { name: "졸업생 가입 체험" }).click();
  await preview.getByRole("heading", { name: "참여 유형 선택" }).waitFor();
  await chooseStep("가입 완료");
  await chooseStep("계속하기");
  await preview.waitForURL(url + "/fare");
  await preview.getByRole("button", { name: /동문 A/ }).waitFor();
  await preview.close();
  console.log("student and alumni preview flow OK");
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
  assert.equal(
    await home.locator(".home-lists .waiting, .home-lists .completed").count(),
    0,
  );
  const carpool = home.getByRole("region", { name: "카풀 모집" });
  await carpool
    .locator('a[href="https://open.kakao.com/o/demoDriver"]')
    .click();
  await carpool.getByText(/예시 글입니다/).waitFor();
  await home.unroute("**/api");
  await home.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await home.getByRole("region", { name: "매칭 대기" }).waitFor();
  await home.reload();
  await home.getByRole("region", { name: "선후배가 나눈 마음" }).waitFor();
  assert.equal(await home.locator(".home-lists .sponsor").count(), 0);
  assert.equal(await home.locator(".waiting a.entry").count(), 0);
  await home.close();
  // Following a public listing selects the same request without reserving it.
  const jump = await browser.newPage({ viewport: { width: 360, height: 800 } });
  jump.setDefaultTimeout(8000);
  const jumpOps = [];
  jump.on("request", (req) => {
    if (req.url() === url + "/api") jumpOps.push(req.postDataJSON().op);
  });
  await jump.goto(url);
  const waitingBoard = jump.getByRole("region", { name: "매칭 대기" });
  const listing = waitingBoard.getByRole("link", { name: /#095/ });
  await listing.click();
  await jump.waitForURL(url + "/fare?request=95");
  await jump.locator('a[href="/login?request=95"]').click();
  await jump.locator(".switch").click();
  await jump.getByRole("button", { name: "동문 A", exact: true }).click();
  const topOffer = jump.locator(".stack section").first();
  await topOffer.getByText(/선택한 신청.*#095/).waitFor();
  await topOffer.getByText("내비게이션 주행 이력 1 보기").waitFor();
  await jump.getByRole("button", { name: "홈으로" }).click();
  await jump.getByLabel("선후배가 나눈 마음 펼치기").click();
  assert.equal(await jump.locator(".completed a.entry").count(), 0);
  await waitingBoard
    .getByRole("button", { name: "매칭 대기 전체 보기" })
    .click();
  await jump.getByRole("dialog").getByRole("link", { name: /#089/ }).click();
  await topOffer.getByText(/선택한 신청.*#089/).waitFor();
  await jump.reload();
  await topOffer.getByText(/선택한 신청.*#089/).waitFor();
  await jump.goto(url + "/fare?request=84");
  await jump.getByText(/#084 신청은 이미 지원이 완료되었습니다/).waitFor();
  await jump.goto(url + "/fare?request=9999");
  await jump.getByText(/#9999 신청은 지금 후원할 수 없습니다/).waitFor();
  assert(!jumpOps.includes("reserve"));
  await jump.goto(url + "/fare?request=89");
  await topOffer.getByText(/선택한 신청.*#089/).waitFor();
  // A different donor reserves the open application while this page is stale.
  const otherDonor = async (op, b = {}) => {
    const response = await jump.request.post(url + "/api", {
      headers: { Origin: url },
      data: { who: "d2", op, b },
    });
    assert.equal(response.status(), 200);
    return response.json();
  };
  await otherDonor("reserve", { id: 89 });
  await topOffer.getByRole("button", { name: "후원하기", exact: true }).click();
  const taken = /#089 신청은 다른 졸업생이 먼저 예약해 후원을 진행 중입니다/;
  await jump.getByRole("alert").filter({ hasText: taken }).waitFor();
  await jump.reload();
  await jump.getByRole("status").filter({ hasText: taken }).waitFor();
  const otherRow = (await otherDonor("me")).rows.find((r) => r.id === 89);
  await otherDonor("cancel", { id: 89, rid: otherRow.rid });
  await jump.reload();
  await topOffer.getByText(/선택한 신청.*#089/).waitFor();
  assert.equal(await jump.getByText(taken).count(), 0);
  await jump.close();
  console.log("home to selected offer, sign-in, reload and stale links OK");
  // Keep each tab mounted across the scheduled opening. Device time is
  // deliberately five minutes fast, and one API response is still closed.
  for (const [path, who, closed, open] of [
    ["/", "guest", "사전등록 중", "신청 접수 중"],
    ["/request", "s1", "지금은 신청 기간이 아닙니다.", "현장 사진"],
    ["/fare", "d1", "후원 예약은", "즉시 15분간 예약됩니다"],
  ]) {
    const tab = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    tab.setDefaultTimeout(5000);
    const start = Date.parse("2026-12-27T09:00:00+09:00");
    const local = start + 300000;
    await tab.clock.install({ time: new Date(local - 30000) });
    await tab.clock.pauseAt(new Date(local - 10000));
    await tab.addInitScript((id) => (sessionStorage.actor = id), who);
    let serverTime = start - 10000;
    let polls = 0;
    await tab.route("**/api", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.starts = new Date(start).toISOString();
      json.intake = json.booking = serverTime >= start && ++polls > 1;
      json.serverTime = polls === 1 ? start - 1 : serverTime;
      if (!json.intake) delete json.publicLists;
      await route.fulfill({ response, json });
    });
    let navigations = 0;
    tab.on("request", (request) => {
      if (request.isNavigationRequest()) navigations++;
    });
    await tab.goto(url + path);
    await tab.getByText(closed).first().waitFor();
    if (path === "/") {
      assert.equal(await tab.locator(".schedule .verified-counts").count(), 1);
      assert.equal(await tab.locator(".participation").count(), 0);
    }
    await tab.clock.fastForward(9999);
    assert.equal(polls, 0);
    serverTime = start;
    const refreshed = tab.waitForResponse("**/api");
    await tab.clock.fastForward(1);
    await (await refreshed).finished();
    assert.equal(polls, 1);
    await tab.getByText(closed).first().waitFor();
    await tab.clock.resume();
    await tab.getByText(open).first().waitFor();
    if (path === "/") {
      assert.equal(await tab.locator(".schedule .verified-counts").count(), 0);
      const counts = tab.locator(".actions + .participation .verified-counts");
      assert.deepEqual(await counts.locator("span").allTextContents(), [
        "발걸음을 내디딘 후배 99명",
        "마음을 보탠 선배 3명",
      ]);
      assert(
        await counts
          .locator("b")
          .first()
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 30),
      );
    }
    assert.equal(navigations, 1);
    await tab.close();
  }
  console.log("opening on home, request and fare without reload OK");
  async function checkKupidExample(page) {
    await page.getByText(/얼굴 사진은 가리셔도 무방합니다/).waitFor();
    const open = page.getByRole("button", { name: "학적정보 예시 크게 보기" });
    if (!existsSync("public/kupid-example-masked.png")) {
      assert.equal(await open.count(), 0);
      await page
        .getByText(/한글 이름, 학번, 학년·학기 옆 학적 상태, 학과·전공/)
        .first()
        .waitFor();
      return;
    }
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
  await menu.getByText("참석 비용 지원 현황").waitFor();
  assert.equal(await menu.locator("figure a").count(), 0);
  await menu.goto(url + "/demo-verify?role=alumni&step=done");
  await menu.getByText("참석 비용 지원 현황").waitFor();
  assert.equal(await menu.getByText("데모 · 인증 과정").count(), 0);
  await menu.goto(url);
  await menu.getByText("참석 비용 지원 현황").waitFor();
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
  for (const id of ["s1", "d1", "d3"]) {
    await menu.evaluate(() => sessionStorage.clear());
    await menu.goto(url + "/login");
    await login(id);
    await menu.waitForURL(url + (id === "s1" ? "/my" : "/fare"));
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
  const photos = s.locator('input[type="file"]');
  assert.match(await photos.first().getAttribute("accept"), /image\/heic/);
  await photos.first().setInputFiles("tests/fixtures/rotated.heic");
  await photos.nth(1).setInputFiles("tests/fixtures/large.heic");
  const previews = s.getByAltText("제출 사진 미리보기");
  await previews.nth(1).waitFor({ timeout: 20000 });
  assert.deepEqual(
    await previews.evaluateAll((imgs) =>
      Promise.all(
        imgs.map(async (img) => {
          await img.decode();
          return [
            img.src.startsWith("data:image/jpeg;"),
            img.naturalWidth,
            img.naturalHeight,
          ];
        }),
      ),
    ),
    [
      [true, 480, 640],
      [true, 1500, 1125],
    ],
  );
  console.log("HEIC photo and receipt previews OK");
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
  const accountConsent = s.getByLabel(/매칭된 후원자에게 계좌 정보/);
  assert(await accountConsent.evaluate((input) => input.validity.valueMissing));
  await accountConsent.check();
  const retention = s.getByLabel(
    /필수.*미입금·송금 오류 확인을 위한 계좌 보관/,
  );
  assert(
    await retention.evaluate(
      (el) => el.required && !el.checked && el.validity.valueMissing,
    ),
  );
  assert(
    await s
      .getByRole("button", { name: "교통비 신청하기", exact: true })
      .isDisabled(),
  );
  await retention.check();
  const fullMessage =
    "후원해 주셔서 감사합니다!  ".padEnd(117, "가") + "끝까지";
  assert.equal(fullMessage.length, 120);
  await s.getByLabel(/후배의 한마디/).fill(fullMessage);
  await click(s, "교통비 신청하기");
  await s.getByText("매칭 대기", { exact: true }).waitFor();
  await a.emulateMedia({ reducedMotion: "reduce" });
  await refresh(a);
  assert.equal(
    await a
      .getByLabel("새로고침")
      .locator("svg")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await a.locator('.refresh-button[data-state="success"]').waitFor();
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
  await reportRow.getByText("s1@example.org").waitFor();
  assert.equal(
    await reportRow.locator(".application-message").textContent(),
    fullMessage,
  );
  await reportRow.getByText("현장 사진", { exact: true }).waitFor();
  await reportRow.getByText("교통편 2 · 영수증", { exact: true }).waitFor();
  assert.equal(await reportRow.getByText("등록 계좌 확인").count(), 0);
  // 브라우저가 페이지를 캐시에 보관해도 관리자 미리보기는 다시 나타나지 않는다.
  const adminPage = reportRow.page();
  const original = reportRow.getByText("현장 사진", { exact: true });
  await original.click();
  const proof = adminPage.getByText(
    /가상 심사 자료 · 실제 이미지는 저장되지 않습니다/,
  );
  await proof.waitFor();
  await adminPage.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await proof.waitFor({ state: "detached" });
  await reportRow.getByText("현장 사진 · 열람함", { exact: true }).click();
  await proof.waitFor();
  await adminPage.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
  });
  await proof.waitFor({ state: "detached" });
  await reportRow.getByText("신고 기각").click();
  await reportRow.waitFor({ state: "hidden" });
  await refresh(d);
  assert.equal(await offer.getByLabel(/선배의 한마디/).count(), 0);
  const confirmations = [];
  const recordConfirm = (dialog) => confirmations.push(dialog.type());
  d.on("dialog", recordConfirm);
  await offer.getByText("후원하기", { exact: true }).click();
  await d.waitForURL(url + "/sponsorships");
  await offer.getByText("계좌 확인하기").waitFor();
  d.off("dialog", recordConfirm);
  assert.deepEqual(confirmations, []);
  const optIn = offer.getByLabel(/후원자 정보 입력 및 공개/);
  assert(!(await optIn.isChecked()));
  assert.equal(await offer.getByLabel("학과·학부").count(), 0);
  await offer.getByLabel(/선배의 한마디/).fill("조심히 다녀오세요!");
  await optIn.check();
  await offer.getByLabel("학과·학부").fill("경영학부");
  await offer.getByLabel("입학 연도 끝 두 자리").fill("19");
  await offer.getByLabel("이름 (선택)").fill("홍길동");
  const assertRevealLast = async () => {
    const last = offer.getByRole("button").last();
    assert.equal((await last.innerText()).trim(), "계좌 확인하기");
    const form = await offer.locator(".sponsor-info").boundingBox();
    assert((await last.boundingBox()).y >= form.y + form.height);
  };
  await assertRevealLast();
  await offer.screenshot({ path: "/tmp/ku-alumni.png" });
  async function saveWithoutJump(section, label) {
    const button = section.getByRole("button", { name: label, exact: true });
    await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const position = () =>
      section.evaluate((el) => [
        window.scrollY,
        el.querySelector(".sponsor-info").getBoundingClientRect().top,
        el.querySelector(".sponsor-info button.primary").getBoundingClientRect()
          .top,
        el.querySelector(".sponsor-info + button").getBoundingClientRect().top,
      ]);
    const before = await position();
    assert(before[0] > 0);
    await button.click();
    await section.getByText("저장 완료", { exact: true }).waitFor();
    assert.deepEqual(await position(), before);
    assert.equal(
      await section
        .getByRole("button", { name: /공개 철회|익명으로 변경/ })
        .count(),
      0,
    );
  }
  await saveWithoutJump(offer, "후원 정보 저장");
  await assertRevealLast();
  await refresh(s);
  await s.getByText(/조심히 다녀오세요/).waitFor();
  assert.equal(await s.getByText(/홍길동/).count(), 0);
  assert.equal(await s.getByText("이 후원자에게 계좌 제공 동의").count(), 0);
  await click(d, "계좌 확인하기");
  await d.getByText(/DEMO-ONLY/).waitFor();
  const unpaidButton = offer.getByRole("button", { name: "미입금·오류 신고" });
  assert.equal(await unpaidButton.count(), 0);
  await click(d, "계좌 수정 요청");
  await offer.getByLabel("수정 요청 사유").selectOption("number");
  assert(await offer.getByText("수정 요청 보내기").isDisabled());
  await offer.getByLabel(/아직 송금하지/).check();
  await click(d, "수정 요청 보내기");
  await offer.getByText("계좌 수정 대기", { exact: true }).waitFor();
  assert.equal(await offer.getByText(/DEMO-ONLY/).count(), 0);
  assert.equal(
    await offer
      .getByRole("button", { name: /송금 완료 표시|계좌 다시 확인/ })
      .count(),
    0,
  );
  await refresh(s);
  await s.getByText("사유 · 계좌번호 오류").waitFor();
  await click(s, "계좌 정보 수정하기");
  await s.getByLabel(/수정한 계좌 정보를/).check();
  assert(await s.getByText("계좌 수정 저장", { exact: true }).isDisabled());
  assert.equal(await retention.isChecked(), false);
  await retention.check();
  await click(s, "계좌 수정 저장");
  await s.getByText("계좌 수정 완료", { exact: true }).waitFor();
  await refresh(d);
  await offer.getByText("수정된 계좌 확인하기").waitFor();
  assert.equal(
    await offer.getByText("송금 완료 표시", { exact: true }).count(),
    0,
  );
  await click(d, "수정된 계좌 확인하기");
  await offer.getByText(/DEMO-UPDATED/).waitFor();
  await d.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await offer.getByText(/DEMO-UPDATED/).waitFor({ state: "detached" });
  await click(d, "수정된 계좌 확인하기");
  await offer.getByText(/DEMO-UPDATED/).waitFor();
  console.log("Account correction, pagehide and same sponsor re-read OK");
  const transferDialog = (page) =>
    page.getByRole("dialog", { name: "송금 완료 확인" });
  const checkTotal = async (scope, expected) => {
    const total = scope.locator(".transfer-amount:visible strong");
    assert.equal(await total.innerText(), expected);
    assert(
      await total.evaluate(
        (el) =>
          parseFloat(getComputedStyle(el).fontSize) >= 24 &&
          el.scrollWidth <= el.clientWidth,
      ),
    );
  };
  await checkTotal(offer, "15,300원");
  await click(d, "송금 완료 표시");
  await checkTotal(transferDialog(d), "15,300원");
  await transferDialog(d).getByText("돌아가기").click();
  await offer.getByText(/DEMO-UPDATED/).waitFor();
  await click(d, "송금 완료 표시");
  await transferDialog(d).getByText("가상 송금 완료").click();
  await offer.getByText("지원 완료", { exact: true }).waitFor();
  assert.equal(await unpaidButton.count(), 0);
  const reportButton = { name: "신고하기", exact: true };
  assert.equal(await offer.getByRole("button", reportButton).count(), 0);
  assert.equal(await offer.getByText(/DEMO-ONLY/).count(), 0);
  await wide.reload();
  await wide
    .getByRole("heading", { name: /선후배가 나눈 마음.*85건/ })
    .waitFor();
  await refresh(s);
  assert.equal(await s.getByText("수령 확인", { exact: true }).count(), 0);
  await s.getByText("감사 인사 남기기 (선택)").click();
  await s.getByLabel(/후원 감사 메시지/).fill("덕분에 잘 다녀왔어요!");
  await s.getByText("감사 인사 게시").click();
  await s.getByText("감사 인사 수정").waitFor();
  await refresh(d);
  await offer.getByText(/덕분에 잘 다녀왔어요/).waitFor();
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
  await wide
    .getByRole("heading", { name: /선후배가 나눈 마음.*85건/ })
    .waitFor();
  await wide.getByLabel("선후배가 나눈 마음 펼치기").click();
  const completedList = wide.getByRole("region", {
    name: "선후배가 나눈 마음",
  });
  await completedList.getByText(/조심히 다녀오세요/).waitFor();
  await completedList
    .getByText("경영학부 19학번 홍길동 선배님이 후원했습니다.")
    .waitFor();
  await wide.getByText(/덕분에 잘 다녀왔어요/).waitFor();
  console.log("three sessions, mobile & desktop OK");
  // Seeded requests belong to fictional students outside the role picker.
  // Run the entire reservation flow from a single sponsor session.
  await refresh(d);
  await d.getByText("예시 신청 #96 예약하기").click();
  const example = d.locator("section").filter({ hasText: "#096" });
  await example.getByText("계좌 확인하기").waitFor();
  await example.getByText("예약 취소").click();
  await example.waitFor({ state: "hidden" });
  await d.getByText("후원 목록 보기", { exact: true }).click();
  await example.getByText("후원하기", { exact: true }).click();

  await d.waitForURL(url + "/sponsorships");
  await example.getByText("계좌 확인하기").waitFor();
  const again = example.getByLabel(/후원자 정보 입력 및 공개/);
  assert(!(await again.isChecked()));
  await again.check();
  assert.equal(await example.getByLabel("이름 (선택)").inputValue(), "홍길동");
  await again.uncheck();
  await example.getByLabel(/선배의 한마디/).fill("응원합니다!");
  await saveWithoutJump(example, "익명으로 저장");
  const savedMessage = example.getByLabel(/선배의 한마디/);
  await savedMessage.fill("수정 중");
  assert(await example.getByText("익명으로 저장").isEnabled());
  await example.getByText("수정 취소").click();
  assert.equal(await savedMessage.inputValue(), "응원합니다!");
  await d.reload();
  await example.getByText("계좌 확인하기").click();
  await example.getByText(/DEMO-ONLY/).waitFor();
  await example
    .getByRole("button", { name: "송금 완료 표시", exact: true })
    .click();
  await transferDialog(d).getByText("가상 송금 완료").click();
  await example.getByText("지원 완료", { exact: true }).waitFor();
  await example.getByText("감사 인사 남기기 (선택)").click();
  await example.getByLabel(/후원 감사 메시지/).fill("감사합니다 선배님!");
  await example.getByText("감사 인사 게시").click();
  await example.getByText(/감사합니다 선배님/).waitFor();
  assert.equal(await example.getByText(/DEMO-ONLY/).count(), 0);
  await wide.reload();
  await wide
    .getByRole("heading", { name: /선후배가 나눈 마음.*86건/ })
    .waitFor();
  await wide.getByLabel("선후배가 나눈 마음 펼치기").click();
  await wide
    .getByRole("region", { name: "선후배가 나눈 마음" })
    .getByText("#096")
    .waitFor();
  const waitingList = wide.getByRole("region", { name: "매칭 대기" });
  assert.equal(
    await completedList.getByRole("button", reportButton).count(),
    0,
  );
  assert.ok((await waitingList.getByRole("button", reportButton).count()) > 0);
  await wide
    .locator("li")
    .filter({ hasText: "#096" })
    .getByText("익명의 선배님이 후원했습니다.")
    .waitFor();
  await offer
    .getByRole("button", { name: "익명으로 변경", exact: true })
    .click();
  await offer.getByText("익명의 선배님이 후원했습니다.").waitFor();
  await wide.reload();
  await wide.getByLabel("선후배가 나눈 마음 펼치기").click();
  await completedList.getByText(/조심히 다녀오세요/).waitFor();
  assert.equal(await wide.getByText(/홍길동/).count(), 0);
  console.log("single-tab sponsor demo OK");
  // Start a second application, switch roles in one tab and follow that same request.
  await s.getByText("지원 신청", { exact: true }).first().click();
  await s.waitForURL(url + "/request");
  const transport = s.getByLabel(/교통수단/).last();
  const riders = s.getByLabel(/택시 탑승 인원 \(명\)/);
  assert.equal(await riders.count(), 0);
  await transport.selectOption("택시");
  assert(await riders.evaluate((el) => el.validity.valueMissing));
  for (const invalid of ["0", "2.5", "100"]) {
    await riders.fill(invalid);
    assert(!(await riders.evaluate((el) => el.validity.valid)));
  }
  await riders.fill("3");
  await transport.selectOption("지하철");
  assert.equal(await riders.count(), 0);
  await transport.selectOption("택시");
  assert.equal(await riders.inputValue(), "");
  await riders.fill("3");
  await s.getByLabel(/영수증 발급일/).fill("2026-12-26");
  await retention.check();
  await s.getByLabel(/매칭된 후원자에게 계좌 정보/).check();
  await s.getByLabel(/개인정보 처리 안내를 확인하고/).check();
  await s.getByLabel(/실제 이용한 교통비만 신청/).check();
  await s.getByLabel(/후배의 한마디/).fill("동일 탭 귀가 시연");
  await click(s, "교통비 신청하기");
  const oneTab = s.locator("section").filter({ hasText: "동일 탭 귀가 시연" });
  await oneTab.getByText("기차 · 택시 3명", { exact: true }).waitFor();
  await oneTab.getByText(/택시 3명 · 1,500원/).waitFor();
  await oneTab.getByRole("heading", { name: "15,300원" }).waitFor();
  await oneTab.getByRole("button", { name: "신청 취소", exact: true }).click();
  await oneTab.waitFor({ state: "detached" });
  assert.equal(await s.getByText("신청 취소", { exact: true }).count(), 0);
  await s.getByText("지원 신청", { exact: true }).first().click();
  await s.waitForURL(url + "/request");
  const car = s.locator("section").filter({
    has: s.getByRole("heading", { name: "교통편 2", exact: true }),
  });
  await car.getByLabel(/교통수단/).selectOption({ label: "자차" });
  const driven = car.locator('input[type="date"]');
  assert.equal(await driven.getAttribute("min"), "2026-12-26");
  assert.equal(await driven.inputValue(), "");
  assert.equal(await car.locator('input[type="time"]').count(), 0);
  assert.equal(await car.getByLabel(/실결제액/).inputValue(), "");
  await driven.fill("2026-12-26");
  await car.getByLabel(/이용 구간/).fill("조치원역 → 서울");
  await car.getByLabel(/실결제액/).fill("17000");
  assert.equal(await car.getByLabel(/실결제액/).inputValue(), "17,000");
  await s
    .getByLabel(/실결제액/)
    .first()
    .fill("210000");
  await s.getByText("227,000원", { exact: true }).waitFor();
  await car.getByText("내비게이션 주행 이력 첨부").waitFor();
  await car
    .locator('input[type="file"]')
    .setInputFiles("tests/fixtures/rotated.heic");
  await car.getByAltText("제출 사진 미리보기").waitFor();
  assert.equal(await retention.isChecked(), false);
  await retention.check();
  await s.getByLabel(/매칭된 후원자에게 계좌 정보/).check();
  await s.getByLabel(/개인정보 처리 안내를 확인하고/).check();
  await s.getByLabel(/실제 이용한 교통비만 신청/).check();
  const returnMessage = "동일 탭 귀가 시연  ".padEnd(117, "나") + "끝까지";
  await s.getByLabel(/후배의 한마디/).fill(returnMessage);
  await click(s, "교통비 신청하기");
  await oneTab.getByText("데모 · 동문 A로 후원하기").click();
  console.log("student cancellation and reapplication OK");
  await s.waitForURL(url + "/fare");
  await oneTab.getByText(/운행일 2026-12-26/).waitFor();
  await oneTab.getByRole("heading", { name: "227,000원" }).waitFor();
  await oneTab.getByText("영수증 1 보기").waitFor();
  await oneTab.getByText("내비게이션 주행 이력 2 보기").click();
  await oneTab.getByText(/시연용 내비게이션 주행 이력 2/).waitFor();
  console.log("private car and train proof order OK");
  await oneTab.getByText("후원하기", { exact: true }).click();
  const draft = oneTab.getByLabel(/선배의 한마디/);
  await draft.fill("안전한 귀가를 응원해요!");
  await s.getByText("후원 목록 보기", { exact: true }).click();
  await s.waitForURL(url + "/fare");
  await s.getByText("진행 중인 후원 확인", { exact: true }).waitFor();
  assert.equal(await draft.inputValue(), "안전한 귀가를 응원해요!");
  assert.equal(
    (await oneTab.getByRole("button").last().innerText()).trim(),
    "계좌 확인하기",
  );
  await s.getByText("진행 중인 후원 확인", { exact: true }).click();
  await s.waitForURL(url + "/sponsorships");
  await oneTab.getByText("계좌 확인하기").click();
  await oneTab.getByText(/DEMO-ONLY/).waitFor();
  assert.equal(await draft.inputValue(), "안전한 귀가를 응원해요!");
  await oneTab.getByText("익명으로 저장").click();
  await oneTab.getByText(/저장 완료/).waitFor();
  await oneTab.getByText(/DEMO-ONLY/).waitFor();
  await checkTotal(oneTab, "227,000원");
  await oneTab
    .getByRole("button", { name: "송금 완료 표시", exact: true })
    .click();
  await checkTotal(transferDialog(s), "227,000원");
  await transferDialog(s).getByText("가상 송금 완료").click();
  await oneTab.getByText("데모 · 학생 A로 감사 인사 남기기").click();
  await s.waitForURL(url + "/my");
  await oneTab.getByText("감사 인사 남기기 (선택)").click();
  await oneTab.getByLabel(/후원 감사 메시지/).fill("귀가 지원 감사합니다");
  await oneTab.getByText("감사 인사 게시").click();
  await oneTab.getByText("감사 인사 삭제").click();
  await oneTab.getByText("감사 인사 남기기 (선택)").waitFor();
  await oneTab
    .getByRole("button", { name: "미입금·오류 신고", exact: true })
    .click();
  await oneTab.getByText("신고 검토 중").waitFor();
  await refresh(a);
  const disputePanel = a
    .locator(".dispute-info")
    .filter({ hasText: "d1@example.org" });
  await disputePanel.waitFor();
  const submitted = a
    .locator(".applicant-info")
    .filter({ hasText: "동일 탭 귀가 시연" });
  await submitted.getByText("s1@example.org").waitFor();
  await submitted.getByText(/26학번/).waitFor();
  assert.equal(
    await submitted.locator(".application-message").textContent(),
    returnMessage,
  );
  assert(
    await submitted
      .locator(".application-message")
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight,
      ),
  );
  await a.getByText(/송금 완료 표시로 신청 증빙 열람이 종료/).waitFor();
  await disputePanel.getByText("익명", { exact: true }).waitFor();
  await disputePanel.getByText(/· 신청자/).waitFor();
  assert.equal(await oneTab.getByText("d1@example.org").count(), 0);
  assert.equal(await disputePanel.getByText(/DEMO-ONLY/).count(), 0);
  await disputePanel.getByText("등록 계좌 확인").click();
  await disputePanel.getByText(/가상은행 DEMO-ONLY/).waitFor();
  await disputePanel.getByText(/예금주 · 김가상/).waitFor();
  await disputePanel.getByText("계좌 숨기기").click();
  assert.equal(await disputePanel.getByText(/김가상/).count(), 0);
  assert.equal(await disputePanel.getByText(/DEMO-ONLY/).count(), 0);
  await oneTab.getByText("입금 확인 후 신고 해제").click();
  await oneTab.getByText("지원 완료", { exact: true }).waitFor();
  await refresh(a);
  await disputePanel.waitFor({ state: "detached" });
  await submitted.waitFor({ state: "detached" });
  console.log("single-tab application, direct transfer, thanks & dispute OK");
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
      await filter.selectOption({ label: "신고" });
      assert.equal(await review.count(), 0);
      await filter.selectOption({ label: "재학생 인증" });
      await review.getByText(/재학생 인증 · #/).waitFor();
      await filter.selectOption({ label: "전체" });
      assert(await review.getByText("승인", { exact: true }).isDisabled());
      // Simulate duplicate flags from the production scan queue without real uploads.
      let conflict = true;
      let duplicatePayload;
      await a.route("**/api", async (route) => {
        const { op, b } = route.request().postDataJSON();
        if (op === "review") {
          duplicatePayload = b;
          return route.fulfill({ json: {} });
        }
        if (op !== "me" || duplicatePayload) return route.continue();
        const response = await route.fetch();
        const json = await response.json();
        for (const q of json.queue || [])
          if (q.kind === "verify" && q.details.role === "student") {
            q.duplicate = true;
            q.details.conflict = conflict;
          }
        await route.fulfill({ response, json });
      });
      await refresh(a);
      await review.getByText("이미 인증된 학번입니다.").waitFor();
      assert(
        await review
          .getByRole("button", { name: "승인", exact: true })
          .isDisabled(),
      );
      conflict = false;
      await refresh(a);
      const manualButton = review.getByRole("button", {
        name: "직접 승인",
        exact: true,
      });
      await manualButton.waitFor();
      assert(await manualButton.isDisabled());
      await review.getByText("증빙 1", { exact: true }).click();
      await click(a, "닫기");
      await review.getByText(/중복 지원이 아닌 경우에만/).waitFor();
      a.removeAllListeners("dialog");
      a.once("dialog", (d) => d.dismiss());
      await manualButton.click();
      assert.equal(duplicatePayload, undefined);
      a.on("dialog", (d) => d.accept());
      const reviewed = a.waitForResponse(
        (r) =>
          r.url() === url + "/api" &&
          r.request().postDataJSON().op === "review",
      );
      await manualButton.click();
      await reviewed;
      assert.equal(duplicatePayload.reason, "MANUAL_DUPLICATE_V1");
      assert.equal(duplicatePayload.kupidReviewed, true);
      assert.match(duplicatePayload.obj, /^[0-9a-f-]{36}$/);
      await review.getByRole("button", { name: "승인", exact: true }).waitFor();
      await a.unrouteAll({ behavior: "wait" });
      console.log(
        "duplicate warning, file view, cancel and explicit manual decision OK",
      );
      await a.route("**/api", async (route) => {
        const body = route.request().postDataJSON();
        if (body.op === "file" && body.b.showSubmittedNumber)
          return route.fulfill({ json: { submittedNumber: "2026123456" } });
        return route.continue();
      });
      await review.getByText(/증빙 1/).click();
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
  assert.equal(await guide.locator(".refund-terms:visible").count(), 0);
  await guide.locator("summary").click();
  await guide.getByText("교통비 부정수급 방지 및 반환 조건").waitFor();
  await guide.getByText("식비·숙박비 부정수급 방지 및 반환 조건").waitFor();
  assert.equal(await guide.locator(".refund-terms:visible").count(), 2);
  await checkKupidExample(wide);
  await click(wide, "졸업생");
  await wide.getByText(/별도 증빙 없이 후원/).waitFor();
  assert.equal(await guide.locator(".step").count(), 3);
  assert.equal(await guide.locator(".receipt-guide").count(), 0);
  await guide.getByText(/기차·고속버스·비행기도 실제 탑승일/).waitFor();
  assert.equal(await guide.locator(".refund-terms:visible").count(), 0);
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
  await wide
    .getByText("고려대학교 재학생은 @korea.ac.kr 이메일로 가입합니다.")
    .waitFor();
  const gmail = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  gmail.setDefaultTimeout(6000);
  await gmail.goto(url + "/signup");
  await gmail.locator("input[type=email]").fill("demo+student@GMAIL.COM");
  await gmail.locator("input[type=password]").fill("mock-only-pass!");
  await gmail.locator(".agree input").check();
  await click(gmail, "가입하고 이메일 인증");
  await gmail
    .getByRole("alert")
    .filter({ hasText: /@korea\.ac\.kr/ })
    .waitFor();
  assert.equal(gmail.url(), url + "/signup");
  await gmail.locator("input[type=email]").fill("demo@korea.ac.kr");
  await gmail.locator("input[type=password]").fill("mock-only-pass!");
  await click(gmail, "가입하고 이메일 인증");
  await click(gmail, "가상 인증 완료");
  await gmail.waitForURL(url + "/verify");
  await gmail.getByRole("button", { name: "심사 요청하기" }).waitFor();
  await gmail.close();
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
  await wide.locator("input[type=email]").fill("demo@gmail.com");
  await click(wide, "가입하고 이메일 인증");
  await click(wide, "가상 인증 완료");
  await wide.waitForURL(url + "/fare");
  await wide.getByRole("heading", { name: "동문 후원" }).waitFor();
  await wide.getByText("내 후원 내역", { exact: true }).waitFor();
  assert.equal(
    await wide.getByText(/졸업 증빙|심사 대기 중|심사 요청하기/).count(),
    0,
  );
  await wide.reload();
  await wide.getByText("내 후원 내역", { exact: true }).waitFor();
  await wide.goto(url + "/verify");
  await wide.getByText("후원 목록 보기", { exact: true }).waitFor();
  await refresh(a);
  assert.equal(await a.getByText(/졸업생 인증 · #/).count(), 0);
  for (const p of [s, a, d, wide])
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("signup, gallery, identity and email-only sponsor OK");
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
