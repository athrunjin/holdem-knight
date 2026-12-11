import { describe, expect, it } from "vitest";

import { ACTION_FITS, nextActionFit } from "./action-fit";

describe("the words on a seated player's 合计 line", () => {
  it("shortens the pause word first, then the settle label, and never drops to an icon", () => {
    expect(ACTION_FITS).toEqual(["full", "short", "shortBoth"]);
  });

  it("stays as it is while everything fits", () => {
    expect(nextActionFit(0, 160, 171, [])).toEqual({ fit: 0, needed: [] });
  });

  it("counts buttons exactly as wide as the room as fitting", () => {
    expect(nextActionFit(0, 171, 171, [])).toEqual({ fit: 0, needed: [] });
  });

  it("takes the next step when the line is too short, and keeps the width it needed", () => {
    expect(nextActionFit(0, 228, 171, [])).toEqual({ fit: 1, needed: [228] });
    expect(nextActionFit(1, 202, 171, [228])).toEqual({ fit: 2, needed: [228, 202] });
  });

  it("goes no further than both words shortened", () => {
    expect(nextActionFit(2, 180, 171, [228, 202])).toEqual({ fit: 2, needed: [228, 202] });
  });

  it("takes a longer word back once the line holds what it needed", () => {
    expect(nextActionFit(2, 160, 202, [228, 202])).toEqual({ fit: 1, needed: [228, 202] });
    expect(nextActionFit(1, 190, 228, [228, 202])).toEqual({ fit: 0, needed: [228, 202] });
  });

  it("keeps the shorter words while the line is still short of that", () => {
    expect(nextActionFit(2, 160, 201, [228, 202])).toEqual({ fit: 2, needed: [228, 202] });
  });

  it("does not grow back before it has ever measured the longer words", () => {
    expect(nextActionFit(1, 160, 400, [])).toEqual({ fit: 1, needed: [] });
  });
});
