import { describe, expect, it } from "vitest";

import { assertLocalUrl, isLocalUrl, NotLocalError } from "./guard";

describe("the local guard", () => {
  it.each([
    "http://127.0.0.1:54321",
    "http://localhost:54321",
    "http://LOCALHOST:54321/",
    "http://[::1]:54321",
    "https://127.0.0.1",
  ])("accepts %s", (url) => {
    expect(isLocalUrl(url)).toBe(true);
    expect(() => assertLocalUrl(url)).not.toThrow();
  });

  it.each([
    "https://abcdefghijklmnop.supabase.co",
    "https://holdem-knight.example.com",
    "http://127.0.0.2:54321",
    "http://localhost.example.com:54321",
    "http://127.0.0.1.nip.io",
    "http://user:pw@127.0.0.1@evil.example.com",
    "http://0.0.0.0:54321",
    "ftp://127.0.0.1",
    "127.0.0.1:54321",
    "",
  ])("refuses %s", (url) => {
    expect(isLocalUrl(url)).toBe(false);
    expect(() => assertLocalUrl(url)).toThrow(NotLocalError);
  });
});
