import assert from "node:assert/strict";
import { createDemoServer, launchBrowser } from "./browser.mjs";

const live = process.argv.includes("--live");
const origin = live
  ? "https://ku-sejong-fare.pages.dev"
  : "http://127.0.0.1:5197";
const server = live
  ? null
  : await createDemoServer({
      server: { host: "127.0.0.1", port: 5197, strictPort: true },
    });
if (server) {
  assert.ok(!server.config.env.VITE_API_URL);
  await server.listen();
}
const browser = await launchBrowser();
const sample = [
  {
    name: "테스트",
    department: "전자및정보공학과",
    cohort: "08",
    count: 28,
    messages: Array.from(
      { length: 28 },
      (_, i) => "후배 여러분의 앞날을 응원합니다! ".repeat((i % 4) + 1) + i,
    ),
  },
  { count: 8, messages: [] },
  { count: 8, messages: ["익명 응원"] },
  {
    name: "동률",
    department: "경영학부",
    cohort: "10",
    count: 8,
    messages: [],
  },
  {
    name: "공개",
    department: "경영학부",
    cohort: "11",
    count: 2,
    messages: ["공개 응원"],
  },
  { count: 1, messages: ["함께해요🌸".repeat(110)] },
  ...Array.from({ length: 12 }, (_, i) => ({
    department: "공공사회·통일외교학부 통일외교안보전공",
    cohort: "15",
    count: 1,
    messages: ["짧은 응원 " + i],
  })),
];
function rank(g) {
  return g.department && g.cohort
    ? g.name
      ? 3
      : 2
    : Number(!!g.messages.length);
}
async function check(width, fixture = false) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  const summary = (r) =>
    live
      ? r.url().endsWith("/fare/summary") && r.method() === "GET"
      : r.url().endsWith("/api") && r.postDataJSON().op === "summary";
  if (fixture)
    await page.route("**/api", async (route) => {
      if (!summary(route.request())) return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      json.publicLists.guestbook = sample;
      await route.fulfill({ response, json });
    });
  const [summaryData] = await Promise.all([
    page
      .waitForResponse((r) => r.ok() && summary(r.request()))
      .then((r) => r.json()),
    page.goto(origin + "/stories#guestbook", {
      waitUntil: "domcontentloaded",
    }),
  ]);
  const {
    publicLists: { guestbook: rows },
  } = summaryData;
  const expected = rows
    .slice()
    .sort(
      (a, b) =>
        b.count - a.count ||
        rank(b) - rank(a) ||
        Number(!!b.messages.length) - Number(!!a.messages.length),
    );
  const book = page.locator("#guestbook");
  await book.locator(".frequency").first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
  });
  const pages = book.getByLabel("방명록 페이지 선택");
  const n = await pages.locator("option").count();
  assert.ok(n >= Math.ceil(rows.length / (width > 900 ? 14 : 10)));
  if (!live && [390, 1200, 320].includes(width))
    await book.screenshot({
      path:
        "tmp/retro-ui/guestbook-" +
        (fixture ? "long-" : "fixed-") +
        width +
        ".png",
      animations: "disabled",
    });
  const data = [];
  let height;
  const occupancy = [];
  for (let i = 1; i <= n; i++) {
    if (i > 1) await pages.selectOption(String(i));
    const info = await book.evaluate((el) => {
      const leaves = [...el.querySelectorAll(".leaf-body")];
      const fit = leaves.every(
        (l) =>
          l.scrollHeight <= l.clientHeight + 1 &&
          !/auto|scroll/.test(getComputedStyle(l).overflowY) &&
          [...l.querySelectorAll("li")].every(
            (li) =>
              li.getBoundingClientRect().bottom <=
                l.getBoundingClientRect().bottom + 1 &&
              li.scrollWidth <= li.clientWidth + 1,
          ),
      );
      return {
        height: el.querySelector(".binding").offsetHeight,
        fit,
        side: leaves.length,
        rowsPerLeaf: leaves.map((l) => l.querySelectorAll("li").length),
        filled: leaves.every((l) => {
          const last = l.querySelector("ol > li:last-child");
          return (
            !last ||
            Math.abs(
              last.getBoundingClientRect().bottom -
                l.getBoundingClientRect().bottom,
            ) < 1
          );
        }),
        wide: document.documentElement.scrollWidth > innerWidth,
        items: [...el.querySelectorAll("li")].map((li) => ({
          number: li.value,
          anonymous:
            li.querySelector(".signature b")?.textContent === "익명의 선배님",
          continued: !!li.querySelector(".continued"),
          count: Number(
            li
              .querySelector(".frequency")
              ?.textContent.replace(/[^0-9]/g, "") || 0,
          ),
          notes: [...li.querySelectorAll(".hand")].map((p) => p.textContent),
        })),
      };
    });
    occupancy.push(...info.rowsPerLeaf);
    assert.ok(info.filled, `Unused space at width ${width}, spread ${i}`);
    height ??= info.height;
    assert.equal(info.height, height);
    assert.equal(info.side, width > 900 ? 2 : 1);
    assert.ok(
      info.fit && !info.wide,
      JSON.stringify({ width, fixture, i, fit: info.fit, wide: info.wide }),
    );
    for (const item of info.items) {
      if (item.continued) {
        assert.equal(item.count, 0);
        assert.equal(item.number, data.length);
        data.at(-1).notes.push(...item.notes);
      } else {
        assert.equal(item.number, data.length + 1);
        data.push(item);
      }
    }
  }
  if (!live && !fixture) {
    assert.ok(occupancy.includes(width > 900 ? 7 : 10));
    assert.ok(occupancy.at(-1) >= 3);
  }
  assert.equal(data.length, rows.length);
  if (fixture) {
    assert.deepEqual(
      data.slice(0, 5).map(({ count, anonymous }) => [count, anonymous]),
      [
        [28, false],
        [8, false],
        [8, true],
        [8, true],
        [2, false],
      ],
    );
    assert.deepEqual(data[2].notes, ["익명 응원"]);
    assert.deepEqual(data[3].notes, []);
  }
  assert.ok(
    data.every(
      (item, i) =>
        item.count === expected[i].count &&
        item.notes.join("") === expected[i].messages.join(""),
    ),
    "Missing or reordered text",
  );
  assert.ok(await book.getByLabel("방명록 다음 장").isDisabled());
  await pages.selectOption("1");
  assert.ok(await book.getByLabel("방명록 이전 장").isDisabled());
  assert.deepEqual(errors, []);
  console.log({
    width,
    fixture,
    height,
    spreads: n,
    maxRows: Math.max(...occupancy),
    lastSpread: occupancy.slice(width > 900 ? -2 : -1),
    groups: rows.length,
    notes: rows.reduce((sum, x) => sum + x.messages.length, 0),
  });
  await page.close();
}
try {
  for (const fixture of live ? [false] : [true, false])
    await Promise.all([320, 390, 901, 1200].map((w) => check(w, fixture)));
} finally {
  await browser.close();
  await server?.close();
}
