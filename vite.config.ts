import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwind from "@tailwindcss/vite";
import { copyFileSync, mkdirSync } from "node:fs";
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
  plugins: [
    vue(),
    tailwind(),
    {
      name: "offline",
      apply: "serve",
      async configureServer(server) {
        if (!server.config.env.VITE_API_URL) {
          const { local } = await import("./demo/server.mjs");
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
        "**/*.pem",
        "**/.git/**",
        "**/supabase/**",
        "**/.supabase/**",
        "**/*.pdf",
        "**/*.md",
      ],
    },
  },
});
