import { describe, expect, it } from "vitest";
import { dueOnReturn, RETURN_GAP } from "./app-update";

describe("a check when the app comes back", () => {
  const last = 1_800_000_000_000;

  it("is due where none has run", () => {
    expect(dueOnReturn(undefined, last)).toBe(true);
  });

  it("waits ten minutes after the last one", () => {
    expect(dueOnReturn(last, last + RETURN_GAP - 1)).toBe(false);
    expect(dueOnReturn(last, last + RETURN_GAP)).toBe(true);
  });

  it("is due where the clock went back past the last one", () => {
    expect(dueOnReturn(last, last - 1)).toBe(true);
  });
});
