import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwind from "@tailwindcss/vite";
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
        "**/*.pdf",
        "**/*.md",
      ],
    },
  },
});
