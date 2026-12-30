import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5193, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const external = [];
  await page.route("**/*", (r) => {
    if (!r.request().url().startsWith("http://127.0.0.1:5193/")) {
      external.push(r.request().url());
      return r.abort();
    }
    return r.continue();
  });
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto("http://127.0.0.1:5193/");
  const result = await page.evaluate(async () => {
    const { reader } = await import("/src/screening/reader.ts");
    const w = await reader();
    const c = document.createElement("canvas");
    c.width = 1050;
    c.height = 500;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    ctx.font = "44px Apple SD Gothic Neo, sans-serif";
    const lines = [
      "고려대학교 재학증명서",
      "성명 홍길동",
      "학번 2026123456",
      "경영학과",
    ];
    lines.forEach((line, i) => ctx.fillText(line, 40, 80 + i * 90));
    const r = await w.read(c.toDataURL("image/jpeg"));
    await w.stop();
    return r;
  });
  console.log("synthetic scan", result);
  assert.match(result.text.replace(/\s/g, ""), /고려대학교/);
  assert.deepEqual(external, []);
} finally {
  await browser.close();
  await server.close();
}
