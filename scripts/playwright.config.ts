import { defineConfig } from "playwright/test";

const baseURL = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./src/e2e",
  use: {
    baseURL,
    locale: "en-US",
    isMobile: true,
    hasTouch: true,
  },
  projects: [360, 393, 412].map((width) => ({
    name: `mobile-${width}`,
    use: { viewport: { width, height: 800 } },
  })),
  webServer: {
    command: "pnpm --filter @holdem-knight/web preview --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
  },
});
