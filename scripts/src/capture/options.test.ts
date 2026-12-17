import { describe, expect, it } from "vitest";

import { captureOptions, slug } from "./options";

const DEFAULTS = { a: ["/", "/me/income"], c: ["/", "/me"] };
const read = (...args: string[]) => captureOptions(args, DEFAULTS);

describe("captureOptions", () => {
  it("takes every default page at the three phone widths when nothing is given", () => {
    expect(read()).toEqual({ pages: DEFAULTS, widths: [360, 393, 412] });
  });

  it("opens a page for both accounts, or for the one it names", () => {
    expect(read("--pages", "/me, a:/players/p-ajie").pages).toEqual({
      a: ["/me", "/players/p-ajie"],
      c: ["/me"],
    });
  });

  it("leaves an account out when no page is for it", () => {
    expect(read("--pages", "c:/me").pages).toEqual({ a: [], c: ["/me"] });
  });

  it("takes the widths given", () => {
    expect(read("--widths", "768,1024").widths).toEqual([768, 1024]);
  });

  it.each([
    [["--pages", "me"], "A page is a route such as /me, not me"],
    [["--pages", "/me,b:/me"], "A page is a route such as /me, not b:/me"],
    [["--pages", " , "], "--pages names no page"],
    [["--pages"], "--pages needs a value"],
    [["--pages", "--widths", "360"], "--pages needs a value"],
    [["--widths", "360,wide"], "--widths takes whole numbers of px, such as 360,393,412"],
    [["--widths", "100"], "--widths takes whole numbers of px, such as 360,393,412"],
    [["--page", "/me"], "Unknown argument --page: use --pages or --widths"],
  ])("refuses %j", (args, message) => {
    expect(() => read(...args)).toThrow(message);
  });
});

describe("slug", () => {
  it("names a route's files", () => {
    expect(["/", "/me/income", "/players/p-ajie/"].map(slug)).toEqual([
      "games",
      "me-income",
      "players-p-ajie",
    ]);
  });
});
