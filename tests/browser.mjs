import { chromium } from "playwright";
import { createServer } from "vite";

// 개발자 PC에서는 Chrome, CI에서는 lockfile의 Playwright와 짝이 맞는 Chromium을 사용한다.
export function launchBrowser() {
  return chromium.launch(
    process.env.TEST_BROWSER === "chromium" ? {} : { channel: "chrome" },
  );
}

// 개발자 PC의 .env.local 설정과 셸에 남아 있는 운영 API 주소를 사용하지 않는다.
export function createDemoServer(config) {
  if (process.env.VITE_API_URL)
    throw new Error("화면 테스트 전에 VITE_API_URL을 해제하세요.");
  return createServer({ ...config, envFile: false });
}
