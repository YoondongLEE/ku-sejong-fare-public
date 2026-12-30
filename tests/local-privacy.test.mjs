import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { isFileLoadingAllowed, loadEnv, resolveConfig } from "vite";

test("개발 서버는 운영 자료를 차단하고 공개 화면 자산만 허용한다", async () => {
  const config = await resolveConfig({ logLevel: "silent" }, "serve");
  for (const path of [
    ".env.pages.local",
    "nested/.env.local",
    "tmp/release/index.html",
    ".supabase/cache/demo.png",
    ".wrangler/state/demo.json",
    "supabase/functions/fare/handler.ts",
    "services/worker/example.py",
    "functions/api/account-notice.js",
    "services/mail/AccountMail.gs",
    "previews/check.png",
    "tools/demo/server.mjs",
    "tools/demo/seed.sql",
    "previews/another/hanyun-letter.webp",
    "R2-test.png",
    "sample.log",
    "service-account-test.json",
    "test-firebase-adminsdk-test.json",
    "backup.sql.gz",
    "auth.key",
  ]) {
    assert.equal(isFileLoadingAllowed(config, resolve(path)), false, path);
  }
  for (const path of [
    "src/home/ClosingHome.vue",
    "src/assets/hanyun-letter.webp",
    "src/assets/closing-letter.txt",
    "tools/demo/winter-assembly.svg",
  ]) {
    assert.equal(isFileLoadingAllowed(config, resolve(path)), true, path);
  }
});

test("브라우저 환경 설정은 공개용 다섯 항목만 사용한다", () => {
  const allowed = [
    "VITE_API_URL",
    "VITE_FIREBASE_API_KEY",
    "VITE_FIREBASE_APP_ID",
    "VITE_FIREBASE_PROJECT_ID",
    "VITE_ORIGIN",
  ];
  // 실패해도 실제 키 값과 계정 정보를 테스트 로그에 남기지 않는다.
  const sample = readFileSync(".env.example", "utf8").split(/\r?\n/);
  const entries = sample
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  assert.equal(entries.length, allowed.length);
  assert.ok(allowed.every((key) => entries.includes(key + "=")));
  for (const mode of ["development", "production", "pages"]) {
    const names = Object.keys(loadEnv(mode, process.cwd(), "VITE_"));
    assert.ok(
      names.every((key) => allowed.includes(key)),
      mode,
    );
  }
});
