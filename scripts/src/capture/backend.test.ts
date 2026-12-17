import { describe, expect, it } from "vitest";

import { NotLocalError } from "../local/guard";
import { assertLocalBackend, staysOnThisMachine } from "./backend";

/** The app's Supabase module as Vite's dev server sends it, its settings on the first line */
const served = (env: Record<string, unknown>) =>
  `import.meta.env = ${JSON.stringify(env)};import { createClient } from "/node_modules/.vite/deps/a.js";
const url = import.meta.env.VITE_SUPABASE_URL;
`;

describe("assertLocalBackend", () => {
  it("accepts a dev server on the local Supabase", () => {
    const module = served({ DEV: true, VITE_SUPABASE_URL: "http://127.0.0.1:54321" });
    expect(() => assertLocalBackend(module)).not.toThrow();
  });

  it("refuses a dev server on a project online", () => {
    const module = served({ VITE_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co" });
    expect(() => assertLocalBackend(module)).toThrow(NotLocalError);
  });

  it.each([
    ["with no Supabase, where nobody can sign in", served({ DEV: true })],
    ["whose settings cannot be read", "<!doctype html><title>Not a module</title>"],
    ["whose settings are cut short", 'import.meta.env = {"VITE_SUPABASE_URL": "http://127'],
  ])("refuses a dev server %s", (_, module) => {
    expect(() => assertLocalBackend(module)).toThrow("pnpm db:env");
  });
});

describe("staysOnThisMachine", () => {
  it.each([
    "http://handflow.localhost:5174/me",
    "http://localhost:5174/src/main.tsx",
    "http://127.0.0.1:54321/auth/v1/token?grant_type=password",
    "data:image/svg+xml,%3Csvg/%3E",
    "blob:http://handflow.localhost:5174/1",
  ])("lets %s through", (url) => {
    expect(staysOnThisMachine(url)).toBe(true);
  });

  it.each([
    "https://abcdefghijklmnop.supabase.co/auth/v1/token",
    "http://localhost.example.com/",
    "https://fonts.example.com/a.woff2",
    "not a url",
  ])("stops %s", (url) => {
    expect(staysOnThisMachine(url)).toBe(false);
  });
});
