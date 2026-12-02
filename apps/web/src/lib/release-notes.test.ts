import { describe, expect, it } from "vitest";
import { LANGUAGES } from "@/i18n";
import { isVersion, releasesOf } from "./release-notes";

const versions = (language: keyof typeof LANGUAGES) =>
  releasesOf(LANGUAGES[language].catalog.releases).map((release) => release.version);

describe("the release notes", () => {
  it("list the same versions in the same order in every language", () => {
    expect(versions("en")).toEqual(versions("zh"));
  });

  it("start with the running version", () => {
    expect(versions("zh")[0]).toBe(__APP_VERSION__);
  });

  it("name each version once, as a release date and a digit", () => {
    const listed = versions("zh");
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.filter((version) => !isVersion(version))).toEqual([]);
  });

  it("say something for every version", () => {
    for (const language of ["zh", "en"] as const) {
      for (const { notes } of releasesOf(LANGUAGES[language].catalog.releases)) {
        expect(notes.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("a version", () => {
  it("is a real date and a digit from 1", () => {
    expect(isVersion("2026.12.02.1")).toBe(true);
    expect(isVersion("2026.12.02.12")).toBe(true);
    expect(isVersion("2028.02.29.1")).toBe(true);
  });

  it("is not a day that does not exist, a digit of 0 or another shape", () => {
    expect(isVersion("2026.02.30.1")).toBe(false);
    expect(isVersion("2026.13.01.1")).toBe(false);
    expect(isVersion("2026.12.02.0")).toBe(false);
    expect(isVersion("2026.12.02.01")).toBe(false);
    expect(isVersion("2026.12.2.1")).toBe(false);
    expect(isVersion("2026.12.02")).toBe(false);
    expect(isVersion("0.1.0")).toBe(false);
  });
});
