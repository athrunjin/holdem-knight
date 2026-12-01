/** When 我的's Player face says that other hosts' games need a connection. */
import { describe, expect, it } from "vitest";
import { otherHostsUnread } from "./played-unread";

describe("other hosts' games not read", () => {
  it("is said where the assignments could not be read, as on a start with no connection", () => {
    expect(otherHostsUnread(null, 0, undefined)).toBe(true);
  });

  it("is said where confirmed records' games could not be read", () => {
    expect(otherHostsUnread([{}], 1, null)).toBe(true);
  });

  it("is not said while the assignments or the games are still being read", () => {
    expect(otherHostsUnread(undefined, 0, undefined)).toBe(false);
    expect(otherHostsUnread([{}], 1, undefined)).toBe(false);
  });

  it("is not said where everything was read, or there is nothing of other hosts' to read", () => {
    expect(otherHostsUnread([], 0, undefined)).toBe(false);
    expect(otherHostsUnread([{}], 1, [])).toBe(false);
    // A record not confirmed, or of the account's own space, has no games to read
    expect(otherHostsUnread([{}], 0, null)).toBe(false);
  });
});
