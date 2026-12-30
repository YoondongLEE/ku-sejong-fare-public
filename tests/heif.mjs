// Run after npm run build. Fixtures are synthetic red/blue halves generated
// with ImageIO (640x480, irot=3 and 4032x3024), never real user photos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import ts from "typescript";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const tab = await browser.newPage();
  const csp = readFileSync("dist/_headers", "utf8").match(
    /Content-Security-Policy: (.+)/,
  )[1];
  const code = ts.transpileModule(readFileSync("src/shared/encodeUpload.ts", "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
  let workerRequests = 0;
  const unexpected = [];
  tab.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 160));
  });
  await tab.route("**/*", (route) => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    const headers = { "Content-Security-Policy": csp };
    if (origin === "https://test.invalid" && req.method() === "GET") {
      if (pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: "<main>Fixture</main>",
          headers,
        });
      if (pathname === "/encodeUpload.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: code,
          headers,
        });
      if (["/heif-worker.js", "/heif/libheif.js"].includes(pathname)) {
        if (pathname === "/heif-worker.js") workerRequests++;
        return route.fulfill({
          contentType: "text/javascript",
          path: "dist" + pathname,
          headers,
        });
      }
    }
    unexpected.push(req.method() + " " + pathname);
    return route.abort();
  });
  await tab.goto("https://test.invalid/");
  const fixture = (name) =>
    readFileSync("tests/fixtures/" + name + ".heic").toString("base64");
  const results = await tab.evaluate(
    async ([small, large]) => {
      const { encodeUpload } = await import("/encodeUpload.js");
      // Force fallback even on a browser with native HEIF support.
      const native = window.createImageBitmap.bind(window);
      window.createImageBitmap = async (img, ...options) => {
        if (img instanceof File && img.type !== "image/jpeg")
          throw Error("unsupported");
        return native(img, ...options);
      };
      const file = (s, name, type) =>
        new File([Uint8Array.from(atob(s), (v) => v.charCodeAt(0))], name, {
          type,
        });
      const issue = async (f) =>
        encodeUpload(f).then(
          () => "unexpected",
          (e) => e.message,
        );
      const broken = await issue(
        file(small.slice(0, 48), "broken.HEIC", "image/heic"),
      );
      const limit = await issue(
        new File([new Blob([new ArrayBuffer(50000001)])], "large.heic", {
          type: "image/heic",
        }),
      );
      const [rotated, photo, proof] = await Promise.all([
        encodeUpload(file(small, "portrait.HEIC", "image/heic")),
        encodeUpload(file(large, "landscape.heif", "image/heif")),
        encodeUpload(file(large, "file", ""), true),
      ]);
      const jpeg = await encodeUpload(
        file(rotated.url.split(",")[1], "converted.heic", "image/jpeg"),
      );
      const im = new Image();
      im.src = rotated.url;
      await im.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(im, 0, 0, 2, 2);
      return {
        broken,
        limit,
        rotated,
        photo,
        proof,
        jpeg,
        colors: [...ctx.getImageData(0, 0, 2, 2).data],
      };
    },
    [fixture("rotated"), fixture("large")],
  );
  assert.deepEqual(unexpected, []);
  assert.equal(results.broken, "heif");
  assert.equal(results.limit, "sourceSize");
  assert.equal(workerRequests, 4);
  assert(results.colors[0] > 190 && results.colors[10] > 190);
  for (const [key, w, h] of [
    ["rotated", 480, 640],
    ["photo", 1500, 1125],
    ["proof", 2500, 1875],
    ["jpeg", 480, 640],
  ]) {
    const img = results[key];
    assert.deepEqual([img.width, img.height], [w, h]);
    assert.match(img.url, /^data:image\/jpeg;base64,/);
    assert(img.size <= (key === "proof" ? 850000 : 580000));
    const handler = new URL(
      "../supabase/functions/fare/handler.ts",
      import.meta.url,
    ).href;
    const test = spawnSync(
      fileURLToPath(new URL("../node_modules/.bin/deno", import.meta.url)),
      [
        "eval",
        "--cached-only",
        "--no-config",
        "--no-lock",
        "--node-modules-dir=none",
        `import {decode} from ${JSON.stringify(handler)}; const img=decode(await new Response(Deno.stdin.readable).text(),${key === "proof"}); if(img.length>850000)throw Error();`,
      ],
      { input: img.url, cwd: tmpdir() },
    );
    assert.equal(test.status, 0, test.stderr.toString().slice(-500));
    console.log(key, w, h, img.size, "server decode OK");
  }
} finally {
  await browser.close();
}
