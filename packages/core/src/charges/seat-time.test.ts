import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../domain";
import { pausedSpans, seatedMs, seatSessions } from "./seat-time";
import { buy, leave, MIN, pause, rebuy, undo } from "./test-events";

describe("seatSessions", () => {
  it("runs from the buy-in to the cash-out", () => {
    const sessions = seatSessions([buy("a", 0), rebuy("a", 20), leave("a", 90)]);
    expect(sessions.get("a")).toEqual([{ from: 0, to: 90 * MIN }]);
  });

  it("leaves a session open while the player is seated", () => {
    expect(seatSessions([buy("a", 5)]).get("a")).toEqual([{ from: 5 * MIN }]);
  });

  it("starts a new session when a cash-out is reversed", () => {
    const out = leave("a", 60);
    const sessions = seatSessions([buy("a", 0), out, undo(out, 100), leave("a", 130)]);
    expect(sessions.get("a")).toEqual([
      { from: 0, to: 60 * MIN },
      { from: 100 * MIN, to: 130 * MIN },
    ]);
  });

  it("ignores hand changes written together", () => {
    const first = buy("a", 0, 300);
    const sessions = seatSessions([first, undo(first, 10), buy("a", 10, 200), leave("a", 40)]);
    expect(sessions.get("a")).toEqual([{ from: 0, to: 40 * MIN }]);
  });

  it("drops a player removed as a mistake", () => {
    const first = buy("a", 0);
    expect(seatSessions([first, undo(first, 15)]).has("a")).toBe(false);
  });

  describe("with a reversal written on a device whose time is behind", () => {
    const out = leave("a", 30);

    it("takes a cash-out back as it comes, so the player never left", () => {
      const sessions = seatSessions([buy("a", 0), undo(out, 29), out, leave("a", 90)]);
      expect(sessions.get("a")).toEqual([{ from: 0, to: 90 * MIN }]);
    });

    it("reads the two the same in either order at one time", () => {
      const back = undo(out, 30);
      for (const pair of [
        [out, back],
        [back, out],
      ]) {
        expect(seatSessions([buy("a", 0), ...pair]).get("a")).toEqual([{ from: 0 }]);
      }
    });

    it("takes no notice of a second reversal of it later", () => {
      const sessions = seatSessions([buy("a", 0), undo(out, 29), out, undo(out, 60)]);
      expect(sessions.get("a")).toEqual([{ from: 0 }]);
    });

    it("drops a player whose only buy-in it takes back", () => {
      const first = buy("a", 10);
      expect(seatSessions([undo(first, 9), first]).has("a")).toBe(false);
    });

    it("lets a pause go on past a cash-out taken back that way", () => {
      const events = [buy("a", 0), pause("a", 20), undo(out, 29), out];
      expect(pausedSpans(events).get("a")).toEqual([{ from: 20 * MIN }]);
    });

    it("property: is the same as with the reversal written at its event's time", () => {
      const step = fc.record({
        kind: fc.constantFrom("buy", "rebuy", "leave"),
        minute: fc.integer({ min: 10, max: 500 }),
        undone: fc.boolean(),
        early: fc.integer({ min: 1, max: 10 }),
      });
      const make = { buy, rebuy, leave };
      const ordered = (events: LedgerEvent[]) =>
        events.toSorted((a, b) => a.occurredAt - b.occurredAt);
      fc.assert(
        fc.property(
          fc.uniqueArray(step, { maxLength: 12, selector: ({ minute }) => minute }),
          (steps) => {
            const written = steps.map((s) => ({ ...s, event: make[s.kind]("a", s.minute) }));
            const withUndo = (behind: boolean) =>
              ordered(
                written.flatMap(({ event, minute, undone, early }) =>
                  undone ? [event, undo(event, behind ? minute - early : minute)] : [event],
                ),
              );
            expect(seatSessions(withUndo(true))).toEqual(seatSessions(withUndo(false)));
          },
        ),
      );
    });
  });

  it("keeps each player apart", () => {
    const sessions = seatSessions([buy("a", 0), buy("b", 10), leave("a", 30), leave("b", 70)]);
    expect(sessions.get("a")).toEqual([{ from: 0, to: 30 * MIN }]);
    expect(sessions.get("b")).toEqual([{ from: 10 * MIN, to: 70 * MIN }]);
  });
});

describe("seatedMs", () => {
  it("adds up sessions and runs an open one to now", () => {
    expect(seatedMs([{ from: 0, to: 10 * MIN }, { from: 20 * MIN }], 50 * MIN)).toBe(40 * MIN);
  });
});
