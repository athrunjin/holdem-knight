import { describe, expect, it } from "vitest";

import { normalizeAccountCode, parseAccountCode } from "./account-code";

describe("an account's code as typed", () => {
  it("is read without spaces or dashes, in upper case", () => {
    expect(normalizeAccountCode(" 7f3a 9c21 ")).toBe("7F3A9C21");
    expect(normalizeAccountCode("7f3a-9c21")).toBe("7F3A9C21");
    expect(normalizeAccountCode("7f3a\t9c\n21")).toBe("7F3A9C21");
  });

  it("is a code only as 8 letters A–F or digits", () => {
    expect(parseAccountCode("7f3a 9c21")).toBe("7F3A9C21");
    expect(parseAccountCode("7F3A9C21")).toBe("7F3A9C21");
    expect(parseAccountCode("7F3A9C2")).toBeUndefined();
    expect(parseAccountCode("7F3A9C210")).toBeUndefined();
    expect(parseAccountCode("7F3A9C2G")).toBeUndefined();
    expect(parseAccountCode("老王老王老王老王")).toBeUndefined();
    expect(parseAccountCode("")).toBeUndefined();
  });
});
