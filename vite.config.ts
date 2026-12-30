// 개발용 서버와 빌드에 필요한 로컬 자산을 구성한다.
import { defineConfig, normalizePath } from "vite";
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import tailwind from "@tailwindcss/vite";
import { existsSync, copyFileSync, mkdirSync } from "node:fs";

// 상위 폴더가 /tmp인 체크아웃에서도 프로젝트 안의 임시 폴더만 차단한다.
const projectRoot = normalizePath(resolve(".")).replace(
  /[\\*?{}[\]()!+@|]/g,
  "\\$&",
);

// Keep the decoder separate and same-origin. heic-to's default blob worker
// cannot run under our worker-src 'self' policy.
mkdirSync("public/heif", { recursive: true });
copyFileSync(
  "node_modules/heic-to/src/lib/libheif-without-unsafe-eval.js",
  "public/heif/libheif.js",
);
copyFileSync("node_modules/heic-to/LICENSE", "public/heif/LICENSE.txt");
mkdirSync("public/ocr", { recursive: true });
for (const file of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz",
]) {
  copyFileSync("node_modules/" + file, "public/ocr/" + file.split("/").pop());
}
copyFileSync(
  "node_modules/tesseract.js/LICENSE.md",
  "public/ocr/tesseract-license.txt",
);
copyFileSync(
  "node_modules/tesseract.js-core/LICENSE",
  "public/ocr/core-license.txt",
);
export default defineConfig({
  // 별도 권한이 필요한 원본은 체크아웃에 포함하지 않는다.
  define: {
    "import.meta.env.HAS_PRINTS": [
      "sejong-assembly.jpg",
      "sejong-picket-front.png",
      "sejong-picket-back.png",
    ].every((file) => existsSync("public/" + file)),
    "import.meta.env.HAS_GUIDE": existsSync("public/kupid-example-masked.png"),
    "import.meta.env.STORY_TEST": false,
  },
  plugins: [
    vue(),
    tailwind(),
    {
      name: "offline",
      apply: "serve",
      // API 설정이 없는 데모는 운영 전용 사전 조회·계수 스크립트를 로드하지 않는다.
      transformIndexHtml: {
        order: "pre",
        handler(html, ctx) {
          if (ctx.server?.config.env.VITE_API_URL) return html;
          return html.replace(/<script [^>]*src="\/(?:home-start|visit-total)\.js"[^>]*><\/script>/g, "");
        },
      },
      async configureServer(server) {
        if (!server.config.env.VITE_API_URL) {
          const { local } = await import("./tools/demo/server.mjs");
          server.middlewares.use("/api", await local());
        }
      },
    },
  ],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/*.{pem,key,p12,pfx,log,dump,bak,sql,sql.gz}",
        "**/*.sqlite*",
        "**/*firebase-adminsdk*.json",
        "**/service-account*.json",
        "**/serviceAccount*.json",
        "**/credentials.json",
        "**/.npmrc",
        "**/.git/**",
        "**/supabase/**",
        "**/.supabase/**",
        "**/.wrangler/**",
        `${projectRoot}/{tmp,services,functions,previews}/**`,
        `${projectRoot}/R2-test.png`,
        // 데모 서버 파일은 Node에서만 읽는다. 화면은 예시 그림만 가져온다.
        `${projectRoot}/tools/demo/*.{mjs,sql}`,
        "**/*.pdf",
        "**/*.md",
      ],
    },
  },
});
