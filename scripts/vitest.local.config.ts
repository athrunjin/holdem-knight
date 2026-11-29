import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

/** Tests that need the local Supabase running (`pnpm db:start`), kept apart from the unit tests. */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("../apps/web/src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.local.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
