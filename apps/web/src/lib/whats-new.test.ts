/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type LoadFacts, readSeen, SEEN_KEY, storeSeen, whatsNewOnLoad } from "./whats-new";

const facts = (changes: Partial<LoadFacts>): LoadFacts => ({
  stored: "2026.11.30.1",
  running: "2026.12.02.1",
  hasNotes: true,
  blocked: false,
  ...changes,
});

describe("what a load does with the what's-new dialog", () => {
  it("shows it after an update to a version with notes", () => {
    expect(whatsNewOnLoad(facts({}))).toBe("show");
  });

  it("does nothing on the version already seen", () => {
    expect(whatsNewOnLoad(facts({ stored: "2026.12.02.1" }))).toBe("nothing");
  });

  it("keeps the version without a word on a first install", () => {
    expect(whatsNewOnLoad(facts({ stored: null }))).toBe("store");
  });

  it("keeps the version without a word where it has no notes", () => {
    expect(whatsNewOnLoad(facts({ hasNotes: false }))).toBe("store");
  });

  it("does nothing, and keeps nothing, over a blocked page", () => {
    expect(whatsNewOnLoad(facts({ blocked: true }))).toBe("nothing");
    expect(whatsNewOnLoad(facts({ blocked: true, stored: null }))).toBe("nothing");
  });

  it("never shows it without storage", () => {
    expect(whatsNewOnLoad(facts({ stored: undefined }))).toBe("nothing");
  });
});

describe("the version kept", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is read back as it was kept, and as null before", () => {
    expect(readSeen()).toBeNull();
    storeSeen("2026.12.02.1");
    expect(localStorage.getItem(SEEN_KEY)).toBe("2026.12.02.1");
    expect(readSeen()).toBe("2026.12.02.1");
  });

  it("is unknown where storage throws, and keeping it does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSeen()).toBeUndefined();
    expect(() => storeSeen("2026.12.02.1")).not.toThrow();
    expect(whatsNewOnLoad(facts({ stored: readSeen() }))).toBe("nothing");
  });
});
