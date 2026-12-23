import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { configDefaults, defineConfig } from "vitest/config";

import { LICENSES_FILE, thirdPartyLicenses } from "./build/third-party-licenses.ts";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: {
    // The app's version is the day it is released and a digit for each release that day, as
    // 2026.12.02.1 (ADR 0059). It is kept as `appVersion`, since `version` must be semver
    __APP_VERSION__: JSON.stringify(pkg.appVersion),
  },
  plugins: [
    // Must come before react(): generates the route tree from src/routes
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    thirdPartyLicenses(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "og-image.png"],
      manifest: {
        name: "Hold’em Knight · Tablebook",
        short_name: "Holdem Knight",
        description: "线下德州扑克组局助手：买入记账、结算、保险、抽水、计时",
        lang: "zh-CN",
        theme_color: "#13241e",
        background_color: "#13241e",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // A file of its own, not a page of the app
        navigateFallbackDenylist: [new RegExp(`^/${LICENSES_FILE.replace(".", "\\.")}$`)],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: true,
  },
  test: {
    // Those need the local Supabase running: `pnpm test:local`
    exclude: [...configDefaults.exclude, "src/**/*.local.test.ts"],
    setupFiles: ["./src/test-setup.ts"],
  },
});
