import assert from "node:assert/strict";
import { createDemoServer, launchBrowser } from "./browser.mjs";
const url = "http://127.0.0.1:5198";
const server = await createDemoServer({
  define: { "import.meta.env.STORY_TEST": true },
  server: { host: "127.0.0.1", port: 5198, strictPort: true },
});
assert.ok(!server.config.env.VITE_API_URL);
await server.listen();
const browser = await launchBrowser();
const context = await browser.newContext();
const errors = [];
const btn = (p, name) => p.getByRole("button", { name, exact: true });
async function page(width, role) {
  const p = await context.newPage();
  p.setDefaultTimeout(8500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  p.on("request", (r) => {
    if (r.postData()?.includes("data:image")) errors.push("sent photo");
  });
  await p.setViewportSize({ width, height: 860 });
  await p.addInitScript((id) => (sessionStorage.actor ??= id), role);
  await p.goto(url + (role === "guest" ? "" : "/stories"), { timeout: 35000 });
  await p.locator(".album").waitFor();
  return p;
}
async function fits(p) {
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
}
const more = (p) => p.getByRole("button", { name: /^이야기 더 보기/ });
async function albumDesign(p) {
  await p.locator(".album .counter").first().waitFor();
  // Compare the default caption color, without hovering a card after navigation.
  await p.mouse.move(0, 0);
  return p.locator(".album").evaluate((album) =>
    [".album-title", ".shot", ".counter", ".caption", ".print"].map(
      (selector) => {
        const style = getComputedStyle(album.querySelector(selector));
        return [
          style.fontSize,
          style.color,
          style.backgroundColor,
          style.borderRadius,
          style.padding,
        ];
      },
    ),
  );
}
async function checkMore(p, batch, total) {
  const cards = p.locator(".album .print");
  const book = p.locator("#guestbook");
  await more(p).waitFor();
  await p.evaluate(() => document.fonts.ready);
  const album = p.locator("#album");
  assert.doesNotMatch(
    await album.innerText(),
    /학교로 향한 길부터|학적 인증을 마친 재학생이 사진을/,
  );
  assert.ok(
    await album
      .locator("h2.album-title")
      .evaluate(
        (el) =>
          el.clientHeight <=
            Math.ceil(parseFloat(getComputedStyle(el).lineHeight)) &&
          el.scrollWidth <= el.clientWidth + 1,
      ),
  );
  assert.equal(await p.locator(".album select").count(), 0);
  assert.equal(await cards.count(), batch);
  const top = () =>
    book.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await top();
  assert.ok(
    await book.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <=
        document.querySelector("#album").getBoundingClientRect().top,
    ),
  );
  for (let n = batch; n < total; n += batch) {
    const original = await cards.allTextContents();
    if (total === 4) {
      await more(p).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await p.screenshot({ path: "/tmp/ku-story-more.png" });
    }
    await more(p).click();
    const expected = Math.min(n + batch, total);
    await cards.nth(expected - 1).waitFor();
    assert.equal(await cards.count(), expected);
    assert.deepEqual((await cards.allTextContents()).slice(0, n), original);
    assert.ok(Math.abs((await top()) - before) < 1);
    await fits(p);
  }
  assert.equal(await more(p).count(), 0);
  console.log(
    "Appended stories with stable guestbook",
    p.viewportSize().width,
    batch,
    total,
  );
}
try {
  const p = await page(390, "guest");
  await fits(p);
  assert.equal(await more(p).count(), 0);
  await p.locator(".album.preview .print").first().waitFor();
  assert.equal(await p.locator(".album.preview .print").count(), 3);
  assert.equal(await p.locator(".album.preview .total").innerText(), "전체 4");
  const homeDesign = await albumDesign(p);
  const strip = p.locator(".album.preview .photos");
  assert.ok(await strip.evaluate((el) => el.scrollWidth > el.clientWidth));
  await strip.locator(".print").first().click();
  await btn(p, "사진 닫기").click();
  await p.locator("#guestbook").waitFor();
  // Among signed entries, frequency takes precedence over having a message.
  const signatures = p.locator("#guestbook li");
  assert.deepEqual(
    (await signatures.locator(".frequency").allTextContents()).slice(0, 3),
    ["총 4회 후원", "총 4회 후원", "총 3회 후원"],
  );
  assert.ok(await signatures.nth(0).locator(".hand").count());
  assert.equal(await signatures.nth(1).locator(".hand").count(), 0);
  assert.ok(await signatures.nth(2).locator(".hand").count());
  assert.ok(
    await p
      .locator(".album")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector("#guestbook").getBoundingClientRect().top,
      ),
  );
  await p.locator(".album").getByRole("link", { name: "전체 보기" }).click();
  await p.waitForURL("**/stories#album");
  assert.deepEqual(await albumDesign(p), homeDesign);
  await p.waitForFunction(
    () =>
      Math.abs(document.querySelector("#album")?.getBoundingClientRect().top) <
      30,
  );
  await p.getByRole("heading", { name: "선후배의 만남" }).waitFor();
  await p.locator("#guestbook").waitFor();
  await p.locator('nav a[href="/"]').click();
  await p.locator(".album.preview").waitFor();
  await p
    .getByRole("navigation")
    .getByRole("link", { name: "선후배의 만남" })
    .click();
  await p.locator('nav a.selected[href="/stories"]').waitFor();
  await p.getByRole("heading", { name: "학생들의 총회 이야기" }).waitFor();
  await p
    .getByRole("link", { name: "학생들의 총회 이야기", exact: true })
    .click();
  await p.waitForFunction(
    () =>
      Math.abs(document.querySelector("#album")?.getBoundingClientRect().top) <
      30,
  );
  await checkMore(p, 3, 4);
  await p.getByRole("link", { name: "선배님들 방명록" }).click();
  await p.waitForFunction(
    () =>
      document.querySelector("#guest-title")?.getBoundingClientRect().top <
      innerHeight / 2,
  );
  await btn(p, "방명록 다음 장").click();
  await btn(p, "방명록 이전 장").click();
  await p.locator('nav a[href="/stories"]').click();
  await p.waitForFunction(() => scrollY === 0);
  await btn(p, "학생 A로 체험하기").click();
  await btn(p, "사진 올리기").waitFor();
  await p
    .locator(".print img")
    .evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
  await p.screenshot({ path: "/tmp/ku-story-mobile.png" });
  const d = await page(1200, "d1");
  await d.getByRole("heading", { name: "함께해 주신 선배님들" }).waitFor();
  for (const width of [320, 375, 390, 901, 1024, 1200]) {
    await d.setViewportSize({ width, height: 860 });
    await fits(d);
    assert.ok(
      await d.evaluate(() => {
        const links = Array.from(document.querySelectorAll("nav a"));
        const box = document.querySelector("nav").getBoundingClientRect();
        return (
          links.length === 5 &&
          links.every((a) => a.scrollWidth <= a.clientWidth + 1) &&
          (innerWidth <= 900 ||
            (document.querySelector(".brand").getBoundingClientRect().right <=
              box.left &&
              box.right <=
                document.querySelector(".switch").getBoundingClientRect().left))
        );
      }),
      "navigation at " + width,
    );
  }
  assert.equal(await btn(d, "사진 올리기").count(), 0);
  await d
    .locator(".print img")
    .evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
  await d.screenshot({ path: "/tmp/ku-story-desktop.png" });
  await btn(p, "사진 올리기").click();
  const submit = btn(p, "익명으로 올리기");
  const file = p.locator(".editor input[type=file]");
  await file.setInputFiles(Array(5).fill("public/korea-university.png"));
  await p.getByText(/한 글에 4장/).waitFor();
  await file.setInputFiles([
    "public/korea-university.png",
    "docs/overview/service.png",
  ]);
  await btn(p, "2번째 사진 빼기").waitFor();
  await p.locator(".editor textarea").fill("함께 걸은 겨울날");
  assert.ok(await submit.isDisabled());
  await p.locator(".editor input[type=checkbox]").check();
  await p.screenshot({ path: "/tmp/ku-story-upload.png" });
  await submit.click();
  await p.getByText("함께 걸은 겨울날", { exact: true }).waitFor();
  await d.getByText("함께 걸은 겨울날", { exact: true }).click();
  const viewer = d.locator("dialog.viewer[open]");
  await btn(viewer, "다음 사진").click();
  await viewer.getByText("2 / 2").waitFor();
  assert.equal(await btn(viewer, "글 삭제").count(), 0);
  await p.reload();
  await btn(p, "내 글").click();
  await p.getByText("함께 걸은 겨울날", { exact: true }).click();
  await btn(p, "글 삭제").click();
  await p.getByText(/아직 올린 사진/).waitFor();
  await viewer.waitFor({ state: "hidden" });
  await btn(p, "사진 올리기").click();
  await btn(p, "예시 사진 2장 넣기").click();
  await p.locator(".editor input[type=checkbox]").check();
  await submit.click();
  const admin = await page(320, "op");
  await fits(admin);
  await admin.locator(".print").filter({ hasText: "익명" }).click();
  await btn(admin, "글 삭제").click();
  await p.getByText(/아직 올린 사진/).waitFor();
  for (let i = 1; i <= 3; ++i) {
    await btn(p, "사진 올리기").click();
    await btn(p, "예시 사진 2장 넣기").click();
    const caption = "사진 " + i + (i === 2 ? " 길었던 하루".repeat(20) : "");
    await p.locator(".editor textarea").fill(caption);
    await p.locator(".editor input[type=checkbox]").check();
    await submit.click();
    await p.locator(".print").filter({ hasText: caption }).waitFor();
  }
  assert.equal(await more(p).count(), 0);
  await p.locator(".filters button").first().click();
  await checkMore(p, 3, 7);
  await checkMore(d, 6, 7);
  for (const width of [768, 320]) {
    await d.setViewportSize({ width, height: 860 });
    assert.equal(await d.locator(".print").count(), 7);
    await d.reload();
    await checkMore(d, width === 320 ? 3 : 6, 7);
  }
  await btn(p, "내 글").click();
  await p.locator(".print").filter({ hasText: "사진 3" }).waitFor();
  await p.locator(".filters button").first().click();
  await more(p).waitFor();
  assert.equal(await p.locator(".print").count(), 3);
  assert.deepEqual(errors, []);
  console.log(
    "Stories demo: home, uploads, consent, viewer, role checks, persistence, cross-tab deletes OK",
  );
} finally {
  await browser.close();
  await server.close();
}
