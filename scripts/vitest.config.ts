import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("../apps/web/src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    // Those need the local Supabase running: `pnpm test:local`
    exclude: ["src/**/*.local.test.ts"],
  },
});
