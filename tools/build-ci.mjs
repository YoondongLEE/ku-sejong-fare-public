// 마감 화면 검사용 빌드는 실제 배포 디렉터리와 인증 설정에서 분리한다.
import { build } from "vite";

for (const key of Object.keys(process.env)) {
  if (key.startsWith("VITE_")) delete process.env[key];
}
Object.assign(process.env, {
  VITE_API_URL: "https://api.example.invalid/functions/v1/fare",
  VITE_FIREBASE_API_KEY: "fixture",
  VITE_FIREBASE_APP_ID: "fixture",
  VITE_FIREBASE_PROJECT_ID: "fixture",
  VITE_ORIGIN: "https://fare.example.invalid",
});
await build({ mode: "ci", envFile: false, build: { outDir: "tmp/ci-build" } });
