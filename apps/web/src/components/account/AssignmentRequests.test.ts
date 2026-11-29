import { describe, expect, it } from "vitest";
import type { MyAssignment } from "@/data/assignments";
import { t } from "@/i18n";
import { detailsOf, pendingOf, recordOf } from "./AssignmentRequests";

const request = (over: Partial<MyAssignment> = {}): MyAssignment => ({
  id: "a1",
  spaceId: "s1",
  status: "pending",
  hostName: "老王",
  recordName: "阿杰",
  recordNumber: 1,
  games: 16,
  firstDay: "2026-08-24",
  lastDay: "2026-11-18",
  assignedAt: "2026-11-28T10:00:00Z",
  ...over,
});

describe("a request's details", () => {
  it("name the record with its number, its games and the days they span", () => {
    expect(recordOf(request())).toBe("阿杰 #0001");
    expect(detailsOf(request())).toEqual([
      t.me.records.record("阿杰 #0001"),
      t.me.records.games(16),
      t.me.records.span(t.me.income.day(8, 24), t.me.income.day(11, 18)),
    ]);
  });

  it("give one day where the games were all on one", () => {
    const one = request({ games: 2, firstDay: "2026-10-03", lastDay: "2026-10-03" });

    expect(detailsOf(one)[2]).toBe(t.me.income.day(10, 3));
  });

  it("say there is no settled game, and leave a record without a number unnumbered", () => {
    const { recordNumber, firstDay, lastDay, ...rest } = request();
    const none: MyAssignment = { ...rest, games: 0 };

    expect(detailsOf(none)).toEqual([t.me.records.record("阿杰"), t.me.records.noGames]);
  });
});

describe("the requests shown", () => {
  it("are the pending ones, oldest first", () => {
    const shown = pendingOf([
      request({ id: "late", assignedAt: "2026-11-29T10:00:00Z" }),
      request({ id: "done", status: "confirmed" }),
      request({ id: "early", assignedAt: "2026-11-01T10:00:00Z" }),
    ]);

    expect(shown.map(({ id }) => id)).toEqual(["early", "late"]);
  });

  it("are none before anything is read, or when nothing is known", () => {
    expect(pendingOf(undefined)).toEqual([]);
    expect(pendingOf(null)).toEqual([]);
  });
});
