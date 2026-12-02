/** A player's own pauses (ADR 0062): the paused spans, and the time and charges that follow. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  type Game,
  type GameTimer,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  ORGANIZER_PLAYER_ID,
  RAKE_PLAYER_ID,
  type TableFeeRule,
  type WageRule,
} from "../domain";
import { createGame, DEFAULT_GAME_SETTINGS, timerRuns } from "../game";
import { latestCashOut, ledgerTotals, soleBuyIn, summarizeByPlayer } from "../ledger";
import { cents } from "../money";
import { settleBooks } from "../reports";
import { chargeStatuses, gameCharges, seatTimes } from "./charges";
import { pausedSince, pausedSpans, seatSessions, withoutPaused } from "./seat-time";
import { buy, leave, MIN, pause, rebuy, resume, undo } from "./test-events";

const HOUR = 60 * MIN;
const NOW = 300 * MIN;
/** Tests read time zero as local midnight. */
const clock = { now: NOW, minuteOfDay: (t: number) => Math.floor(t / MIN) % 1440 };
const allDay = { elapsedMs: 24 * HOUR, runs: [{ from: 0, to: 24 * HOUR }] };
const spans = (events: LedgerEvent[], playerId = "a") => pausedSpans(events).get(playerId);

describe("pausedSpans", () => {
  it("runs from a pause to its resume, and stays open while paused", () => {
    expect(spans([buy("a", 0), pause("a", 30), resume("a", 50)])).toEqual([
      { from: 30 * MIN, to: 50 * MIN },
    ]);
    expect(spans([buy("a", 0), pause("a", 100)])).toEqual([{ from: 100 * MIN }]);
  });

  it("leaves out a pause reversed after its resume, and the resume then does nothing", () => {
    const paused = pause("a", 30);
    const events = [buy("a", 0), paused, resume("a", 50), undo(paused, 70)];
    expect(spans(events)).toBeUndefined();
    expect(pausedSince(events, "a")).toBeUndefined();
  });

  it("leaves a reversed resume out, so the player is paused from the pause on", () => {
    const resumed = resume("a", 50);
    expect(spans([buy("a", 0), pause("a", 30), resumed, undo(resumed, 70)])).toEqual([
      { from: 30 * MIN },
    ]);
    // Until a later resume or cash-out
    expect(
      spans([buy("a", 0), pause("a", 30), resumed, undo(resumed, 70), resume("a", 90)]),
    ).toEqual([{ from: 30 * MIN, to: 90 * MIN }]);
    expect(
      spans([buy("a", 0), pause("a", 30), resumed, undo(resumed, 70), leave("a", 120)]),
    ).toEqual([{ from: 30 * MIN, to: 120 * MIN }]);
  });

  it("ignores a pause while paused or not seated, and a resume while not paused", () => {
    expect(spans([buy("a", 0), pause("a", 30), pause("a", 40), resume("a", 50)])).toEqual([
      { from: 30 * MIN, to: 50 * MIN },
    ]);
    expect(spans([pause("a", 0), buy("a", 10), leave("a", 20), pause("a", 30)])).toBeUndefined();
    expect(spans([buy("a", 0), resume("a", 10), pause("a", 30), resume("a", 40)])).toEqual([
      { from: 30 * MIN, to: 40 * MIN },
    ]);
  });

  it("ends a pause at a cash-out, and sitting down again starts unpaused", () => {
    const out = leave("a", 60);
    const events = [buy("a", 0), pause("a", 30), out, undo(out, 90)];
    expect(spans(events)).toEqual([{ from: 30 * MIN, to: 60 * MIN }]);
    expect(pausedSince(events, "a")).toBeUndefined();
    // A resume after the return does nothing
    expect(spans([...events, resume("a", 100)])).toEqual([{ from: 30 * MIN, to: 60 * MIN }]);
  });

  it("ends a pause when every record is taken back, and a new buy-in starts unpaused", () => {
    const first = buy("a", 0);
    const events = [first, pause("a", 10), undo(first, 20)];
    expect(spans(events)).toBeUndefined();
    expect(seatSessions(events).has("a")).toBe(false);
    const again = [...events, buy("a", 40)];
    expect(spans(again)).toBeUndefined();
    expect(pausedSince(again, "a")).toBeUndefined();
  });

  it("keeps a pause through hand changes written together", () => {
    const first = buy("a", 0, 300);
    const events = [first, pause("a", 5), undo(first, 10), buy("a", 10, 200), rebuy("a", 20)];
    expect(spans(events)).toEqual([{ from: 5 * MIN }]);
  });

  it("counts the seat change of a timestamp first, then pauses and resumes in ledger order", () => {
    // Sitting down and pausing at once, the pause written first
    expect(spans([pause("a", 0), buy("a", 0)])).toEqual([{ from: 0 }]);
    // Leaving and pausing at once: the pause finds the player gone
    expect(spans([buy("a", 0), pause("a", 30), leave("a", 30)])).toBeUndefined();
    // A pause and a resume at one timestamp make a zero-length pause
    expect(spans([buy("a", 0), pause("a", 30), resume("a", 30)])).toEqual([
      { from: 30 * MIN, to: 30 * MIN },
    ]);
    expect(spans([buy("a", 0), resume("a", 30), pause("a", 30)])).toEqual([{ from: 30 * MIN }]);
  });

  it("never pauses the insurance seat, the rake seat or the organizer", () => {
    const seats = [INSURANCE_PLAYER_ID, RAKE_PLAYER_ID, ORGANIZER_PLAYER_ID];
    const events = seats.flatMap((id) => [buy(id, 0), pause(id, 10)]);
    expect(pausedSpans(events).size).toBe(0);
    for (const id of seats) expect(pausedSince(events, id)).toBeUndefined();
  });

  it("keeps each player apart", () => {
    const events = [buy("a", 0), buy("b", 0), pause("a", 10), pause("b", 20), resume("a", 30)];
    expect(spans(events, "a")).toEqual([{ from: 10 * MIN, to: 30 * MIN }]);
    expect(spans(events, "b")).toEqual([{ from: 20 * MIN }]);
  });

  it("does not stop a player being removed as a mistake, and their pause then counts for nothing", () => {
    const first = buy("a", 0);
    const paused = [first, pause("a", 10)];
    expect(soleBuyIn(paused, "a")).toBe(first);
    const removed = [...paused, undo(first, 20)];
    expect(seatTimes({ timer: allDay }, removed, NOW)).toEqual([]);
    expect(
      gameCharges(
        { tableFee: { amount: cents(100), minMinutes: 0 }, timer: allDay },
        removed,
        clock,
      ),
    ).toEqual([]);
  });
});

describe("pausedSince", () => {
  it("is when the pause in effect began", () => {
    expect(pausedSince([buy("a", 0), pause("a", 30)], "a")).toBe(30 * MIN);
    expect(pausedSince([buy("a", 0), pause("a", 30), resume("a", 40)], "a")).toBeUndefined();
    expect(pausedSince([buy("a", 0)], "a")).toBeUndefined();
    expect(pausedSince([buy("a", 0), pause("a", 30)], "b")).toBeUndefined();
  });

  it("is undefined once the pause is undone", () => {
    const paused = pause("a", 30);
    expect(pausedSince([buy("a", 0), paused, undo(paused, 35)], "a")).toBeUndefined();
  });
});

describe("withoutPaused", () => {
  it("takes the paused spans out of the sessions, running open ones to now", () => {
    expect(
      withoutPaused(
        [{ from: 0, to: 60 * MIN }, { from: 90 * MIN }],
        [{ from: 30 * MIN, to: 100 * MIN }, { from: 120 * MIN }],
        150 * MIN,
      ),
    ).toEqual([
      { from: 0, to: 30 * MIN },
      { from: 100 * MIN, to: 120 * MIN },
    ]);
  });

  it("leaves the sessions as they are with no pause or a zero-length one", () => {
    const sessions = [{ from: 0, to: 60 * MIN }, { from: 90 * MIN }];
    expect(withoutPaused(sessions, [], NOW)).toEqual(sessions);
    expect(withoutPaused(sessions, [{ from: 30 * MIN, to: 30 * MIN }], NOW)).toEqual([
      { from: 0, to: 60 * MIN },
      { from: 90 * MIN, to: NOW },
    ]);
  });
});

describe("counted time with a player's pauses", () => {
  const tableFee = { amount: cents(10_000), minMinutes: 90 };

  it("takes the paused span out of the player's time, and nobody else's", () => {
    const events = [buy("a", 0), buy("b", 0), pause("a", 30), resume("a", 50), leave("a", 120)];
    expect(seatTimes({ timer: allDay }, events, NOW)).toEqual([
      { playerId: "a", seatedMs: 100 * MIN },
      { playerId: "b", seatedMs: NOW },
    ]);
  });

  it("counts the table fee's threshold from what is left", () => {
    // 100 minutes at the table, 20 of them paused: 80 count, short of 90
    const events = [buy("a", 0), pause("a", 30), resume("a", 50), leave("a", 100)];
    const [status] = chargeStatuses({ tableFee, timer: allDay }, events, clock);
    expect(status).toMatchObject({ seatedMs: 80 * MIN, tableFee: 0, tableFeeShortMs: 10 * MIN });
    const unpaused = chargeStatuses(
      { tableFee, timer: allDay },
      [buy("a", 0), leave("a", 100)],
      clock,
    );
    expect(unpaused[0]).toMatchObject({ seatedMs: 100 * MIN, tableFee: 10_000 });
  });

  it("charges each wage generation on the time left", () => {
    const events = [buy("a", 0), pause("a", 30), resume("a", 50), leave("a", 120)];
    const legacy = chargeStatuses({ wage: { hourly: cents(3000) }, timer: allDay }, events, clock);
    expect(legacy[0]?.wageParts).toEqual([
      { part: "base", hourly: 3000, minutes: 100, amount: 5000 },
    ]);
    const segmented: WageRule = { hourly: cents(3000), unitMinutes: 60, roundUp: true };
    expect(chargeStatuses({ wage: segmented, timer: allDay }, events, clock)[0]?.wageParts).toEqual(
      [{ part: "base", hourly: 3000, minutes: 120, amount: 6000 }],
    );
    const byUnit: WageRule = { hourly: cents(3000), unitMinutes: 15, rounding: "down" };
    expect(chargeStatuses({ wage: byUnit, timer: allDay }, events, clock)[0]?.wageParts).toEqual([
      { part: "base", hourly: 3000, minutes: 90, amount: 4500 },
    ]);
  });

  it("counts nothing twice with the game clock paused as well", () => {
    // The clock stops 1:00 to 1:30; the player is paused 0:30 to 2:00: 30 + 60 minutes count
    const timer: GameTimer = {
      elapsedMs: 150 * MIN,
      runs: [
        { from: 0, to: 60 * MIN },
        { from: 90 * MIN, to: 180 * MIN },
      ],
    };
    const events = [buy("a", 0), pause("a", 30), resume("a", 120), leave("a", 180)];
    expect(seatTimes({ timer }, events, NOW)).toEqual([{ playerId: "a", seatedMs: 90 * MIN }]);
    // Resuming the clock does not start a paused player's time
    const stillPaused = [buy("a", 0), pause("a", 30)];
    const running: GameTimer = { ...timer, runningSince: 200 * MIN };
    expect(seatTimes({ timer: running }, stillPaused, NOW)).toEqual([
      { playerId: "a", seatedMs: 30 * MIN },
    ]);
  });

  it("switches a paused player to the after-hours rate when an unpaused player switches", () => {
    const rule: WageRule = {
      hourly: cents(2500),
      adjustment: { kind: "after_start", afterHours: 1, hourly: cents(6000) },
    };
    // Both sit 0:00 to 2:00; a is paused 0:30 to 1:00. The clock shows 1 hour at 1:00 for both
    const events = [buy("a", 0), buy("b", 0), pause("a", 30), resume("a", 60)];
    const played = [...events, leave("a", 120), leave("b", 120)];
    const [a, b] = chargeStatuses({ wage: rule, timer: allDay }, played, clock);
    expect(a?.wageParts).toEqual([
      { part: "base", hourly: 2500, minutes: 30, amount: 1250 },
      { part: "adjusted", hourly: 6000, minutes: 60, amount: 6000 },
    ]);
    expect(b?.wageParts).toEqual([
      { part: "base", hourly: 2500, minutes: 60, amount: 2500 },
      { part: "adjusted", hourly: 6000, minutes: 60, amount: 6000 },
    ]);
  });

  it("starts game time segments from the clock alone", () => {
    const rule: WageRule = {
      hourly: cents(3000),
      unitMinutes: 15,
      rounding: "nearest",
      afterStartSegments: [{ afterHours: 1, hourly: cents(6000) }],
    };
    // a is paused from the moment the game starts until 0:30: the segment still begins at 1:00
    const played = [buy("a", 0), pause("a", 0), resume("a", 30), leave("a", 120)];
    const [a] = chargeStatuses({ wage: rule, timer: allDay }, played, clock);
    expect(a?.wageParts).toEqual([
      { part: "base", hourly: 3000, minutes: 30, amount: 1500 },
      { part: "after-1", hourly: 6000, minutes: 60, amount: 6000 },
    ]);
  });

  it("takes pauses out on a clock from before runs were kept, its switch at the first seat", () => {
    const rule: WageRule = {
      hourly: cents(2500),
      adjustment: { kind: "after_start", afterHours: 1, hourly: cents(6000) },
    };
    const timer = { elapsedMs: 5 * MIN };
    // a sits at 0:30 and pauses at once until 1:00; the switch stays at 1:30
    const played = [buy("a", 30), pause("a", 30), resume("a", 60), leave("a", 150)];
    expect(gameCharges({ wage: rule, timer }, played, clock)).toEqual([
      expect.objectContaining({ part: "base", minutes: 30, amount: 1250 }),
      expect.objectContaining({ part: "adjusted", minutes: 60, amount: 6000 }),
    ]);
  });

  it("runs a pause still in effect to now", () => {
    const events = [buy("a", 0), pause("a", 100)];
    expect(seatTimes({ timer: allDay }, events, NOW)).toEqual([
      { playerId: "a", seatedMs: 100 * MIN },
    ]);
    expect(seatTimes({ timer: allDay }, events, NOW + HOUR)).toEqual([
      { playerId: "a", seatedMs: 100 * MIN },
    ]);
  });
});

// Properties

const PLAYERS = ["p0", "p1", "p2", ORGANIZER_PLAYER_ID, INSURANCE_PLAYER_ID];
type Op = "buy" | "leave" | "return" | "remove" | "pause" | "resume" | "undoPause" | "undoResume";
const CHIP_OPS: Op[] = ["buy", "leave", "return", "remove"];
const ALL_OPS: Op[] = [...CHIP_OPS, "pause", "resume", "undoPause", "undoResume"];
const stepOf = (ops: Op[]) =>
  fc.record({
    player: fc.integer({ min: 0, max: PLAYERS.length - 1 }),
    op: fc.constantFrom(...ops),
    // 0 writes it with the step before
    gap: fc.integer({ min: 0, max: 25 }),
  });
type Step = { player: number; op: Op; gap: number };

let nextId = 0;
const meta = (minute: number) => ({
  id: `q${++nextId}`,
  organizerId: "me",
  gameId: "g",
  occurredAt: minute * MIN,
});
const isPauseEvent = (e: LedgerEvent) => e.type === "seat_pause" || e.type === "seat_resume";

/**
 * Writes the steps as the app would from the ledger before each, but pauses and resumes whatever
 * the player's state, so `core` has to ignore those that do nothing.
 */
function ledgerOf(steps: readonly Step[]): LedgerEvent[] {
  const events: LedgerEvent[] = [];
  let at = 0;
  for (const { player, op, gap } of steps) {
    at = Math.min(at + gap, 290);
    const playerId = PLAYERS[player] ?? "p0";
    const seated = summarizeByPlayer(events).find((p) => p.playerId === playerId)?.seated;
    const undoLast = (type: LedgerEvent["type"]) => {
      const undone = new Set(
        events.flatMap((e) => (e.type === "reversal" ? [e.reversedEventId] : [])),
      );
      const last = events.findLast(
        (e) => e.type === type && "playerId" in e && e.playerId === playerId && !undone.has(e.id),
      );
      if (last) events.push({ ...meta(at), type: "reversal", reversedEventId: last.id });
    };
    switch (op) {
      case "buy":
        if (seated === false) break;
        events.push({ ...meta(at), type: seated ? "rebuy" : "buy_in", playerId, chips: 1000 });
        break;
      case "leave":
        if (seated) events.push({ ...meta(at), type: "cash_out", playerId, chips: 700 });
        break;
      case "return": {
        const out = latestCashOut(events, playerId);
        if (out && seated === false) {
          events.push({ ...meta(at), type: "reversal", reversedEventId: out.id });
        }
        break;
      }
      case "remove": {
        const sole = soleBuyIn(events, playerId);
        if (sole) events.push({ ...meta(at), type: "reversal", reversedEventId: sole.id });
        break;
      }
      case "pause":
        events.push({ ...meta(at), type: "seat_pause", playerId });
        break;
      case "resume":
        events.push({ ...meta(at), type: "seat_resume", playerId });
        break;
      case "undoPause":
        undoLast("seat_pause");
        break;
      case "undoResume":
        undoLast("seat_resume");
        break;
    }
  }
  return events;
}

/** Puts an event in its place in time, after those written at or before it. */
function inserted(events: readonly LedgerEvent[], ...added: LedgerEvent[]): LedgerEvent[] {
  let list = [...events];
  for (const event of added) {
    const index = list.findLastIndex((e) => e.occurredAt <= event.occurredAt) + 1;
    list = [...list.slice(0, index), event, ...list.slice(index)];
  }
  return list;
}

/** A clock with up to three runs, maybe still running, or from before runs were kept. */
const timerArb: fc.Arbitrary<GameTimer> = fc.oneof(
  fc.constant({ elapsedMs: 5 * MIN }),
  fc.uniqueArray(fc.integer({ min: 0, max: 300 }), { maxLength: 7 }).map((marks) => {
    const sorted = marks.toSorted((a, b) => a - b).map((m) => m * MIN);
    const runs = [];
    for (let i = 0; i + 1 < sorted.length; i += 2) {
      runs.push({ from: sorted[i] ?? 0, to: sorted[i + 1] ?? 0 });
    }
    const elapsedMs = runs.reduce((all, r) => all + r.to - r.from, 0);
    const last = sorted.length % 2 === 1 ? sorted.at(-1) : undefined;
    return last === undefined ? { elapsedMs, runs } : { elapsedMs, runs, runningSince: last };
  }),
);

/** Wages of one rate in each generation: less time never costs more. */
const oneRate = fc.constantFrom<WageRule>(
  { hourly: cents(3000) },
  { hourly: cents(2500), unitMinutes: 30, roundUp: true },
  { hourly: cents(2550), unitMinutes: 15, rounding: "up" },
  { hourly: cents(3000), unitMinutes: 1, rounding: "nearest" },
  { hourly: cents(3000), unitMinutes: 60, rounding: "down" },
);
/** Any rule, with segments and adjustments. */
const anyRule = fc.oneof(
  oneRate,
  fc.constantFrom<WageRule>(
    {
      hourly: cents(2500),
      adjustment: { kind: "after_start", afterHours: 1, hourly: cents(6000) },
    },
    {
      hourly: cents(2500),
      adjustment: { kind: "time_of_day", fromHour: 2, toHour: 4, hourly: cents(4000) },
    },
    {
      hourly: cents(3000),
      unitMinutes: 15,
      rounding: "nearest",
      timeSegments: [{ fromHour: 2, toHour: 4, hourly: cents(4500) }],
      afterStartSegments: [{ afterHours: 1, hourly: cents(6000) }],
    },
    {
      hourly: cents(3000),
      unitMinutes: 30,
      roundUp: false,
      afterStartSegments: [{ afterHours: 2, hourly: cents(5000) }],
    },
  ),
);
const feeArb: fc.Arbitrary<TableFeeRule> = fc.record({
  amount: fc.constant(cents(5000)),
  minMinutes: fc.integer({ min: 0, max: 150 }),
});

const gameWith = (timer: GameTimer, wage: WageRule | undefined, tableFee?: TableFeeRule): Game => ({
  ...createGame({ id: "g", organizerId: "me", createdAt: 0 }, DEFAULT_GAME_SETTINGS),
  timer,
  ...(wage && { wage }),
  ...(tableFee && { tableFee }),
});

const total = (amounts: readonly { amount: number }[]) =>
  amounts.reduce((all, { amount }) => all + amount, 0);

describe("a player's pauses, as properties", () => {
  it("(1) a pause and resume never add to anyone's time or charges, nor change another player's", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf(CHIP_OPS), { minLength: 3, maxLength: 30 }),
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 200 }),
        timerArb,
        oneRate,
        anyRule,
        feeArb,
        (steps, who, from, length, timer, rate, rule, tableFee) => {
          const base = ledgerOf(steps);
          const playerId = PLAYERS[who] ?? "p0";
          const paused = inserted(
            base,
            { ...meta(from), type: "seat_pause", playerId },
            { ...meta(Math.min(from + length, 300)), type: "seat_resume", playerId },
          );
          const before = chargeStatuses(gameWith(timer, rate, tableFee), base, clock);
          const after = chargeStatuses(gameWith(timer, rate, tableFee), paused, clock);
          expect(after.map((s) => s.playerId)).toEqual(before.map((s) => s.playerId));
          after.forEach((status, i) => {
            const was = before[i];
            if (!was) throw new Error("A player went missing");
            expect(status.seatedMs).toBeLessThanOrEqual(was.seatedMs);
            expect(status.tableFee).toBeLessThanOrEqual(was.tableFee);
            expect(total(status.wageParts)).toBeLessThanOrEqual(total(was.wageParts));
            if (status.playerId !== playerId) expect(status).toEqual(was);
          });
          // Under any rule, another player's status stays as it was
          const others = (events: LedgerEvent[]) =>
            chargeStatuses(gameWith(timer, rule, tableFee), events, clock).filter(
              (s) => s.playerId !== playerId,
            );
          expect(others(paused)).toEqual(others(base));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("(2) a zero-length pause changes nothing", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf(ALL_OPS), { minLength: 3, maxLength: 30 }),
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 0, max: 300 }),
        timerArb,
        anyRule,
        feeArb,
        (steps, who, at, timer, rule, tableFee) => {
          const base = ledgerOf(steps);
          // Only where the player is not paused already, so the resume ends this pause alone
          const playerId = PLAYERS[who] ?? "p0";
          const upTo = base.filter((e) => e.occurredAt <= at * MIN);
          fc.pre(pausedSince(upTo, playerId) === undefined);
          const zero = inserted(
            base,
            { ...meta(at), type: "seat_pause", playerId },
            { ...meta(at), type: "seat_resume", playerId },
          );
          const game = gameWith(timer, rule, tableFee);
          expect(chargeStatuses(game, zero, clock)).toEqual(chargeStatuses(game, base, clock));
          expect(settleBooks(game, zero, clock)).toEqual(settleBooks(game, base, clock));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("(3) a pause and its reversal are as if neither were written", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf(CHIP_OPS), { minLength: 3, maxLength: 30 }),
        fc.integer({ min: 0, max: 2 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 200 }),
        fc.option(fc.integer({ min: 0, max: 200 }), { nil: undefined }),
        timerArb,
        anyRule,
        feeArb,
        (steps, who, at, later, resumeAfter, timer, rule, tableFee) => {
          const base = ledgerOf(steps);
          const playerId = PLAYERS[who] ?? "p0";
          const paused = { ...meta(at), type: "seat_pause" as const, playerId };
          const undoneAt = Math.min(at + later, 300);
          // A resume between them does nothing once the pause is undone
          const resumeAt =
            resumeAfter === undefined ? undefined : Math.min(at + resumeAfter, undoneAt);
          const withBoth = inserted(
            base,
            paused,
            ...(resumeAt === undefined
              ? []
              : [{ ...meta(resumeAt), type: "seat_resume" as const, playerId }]),
            { ...meta(undoneAt), type: "reversal", reversedEventId: paused.id },
          );
          const game = gameWith(timer, rule, tableFee);
          expect(chargeStatuses(game, withBoth, clock)).toEqual(chargeStatuses(game, base, clock));
          expect(settleBooks(game, withBoth, clock)).toEqual(settleBooks(game, base, clock));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("(4) counted time is the time seated, while the clock ran, and not paused", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf(ALL_OPS), { minLength: 3, maxLength: 40 }),
        timerArb,
        (steps, timer) => {
          const events = ledgerOf(steps);
          const sessions = seatSessions(events);
          const paused = pausedSpans(events);
          const runs = timerRuns(timer, NOW);
          const inside = (list: readonly { from: number; to?: number }[], t: number) =>
            list.some(({ from, to = NOW }) => from <= t && t < to);
          const expected = (playerId: string) => {
            let minutes = 0;
            for (let m = 0; m < 300; m++) {
              const t = m * MIN;
              const seated = inside(sessions.get(playerId) ?? [], t);
              const running = runs === undefined || inside(runs, t);
              const isPaused = inside(paused.get(playerId) ?? [], t);
              if (seated && running && !isPaused) minutes += 1;
            }
            return minutes * MIN;
          };
          for (const { playerId, seatedMs } of seatTimes({ timer }, events, NOW)) {
            expect(seatedMs).toBe(expected(playerId));
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it("(5) stacks, results and the table's balance are the same without the pause events", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf(ALL_OPS), { minLength: 3, maxLength: 40 }),
        timerArb,
        (steps, timer) => {
          const events = ledgerOf(steps);
          const byId = new Map(events.map((e) => [e.id, e]));
          const chipsOnly = events.filter((e) => {
            if (isPauseEvent(e)) return false;
            const target = e.type === "reversal" ? byId.get(e.reversedEventId) : undefined;
            return !(target && isPauseEvent(target));
          });
          const players = summarizeByPlayer(events);
          expect(players).toEqual(summarizeByPlayer(chipsOnly));
          expect(ledgerTotals(players)).toEqual(ledgerTotals(summarizeByPlayer(chipsOnly)));
          // With no time charges, the settlement is the same to the cent
          const game = gameWith(timer, undefined);
          expect(settleBooks(game, events, clock)).toEqual(settleBooks(game, chipsOnly, clock));
        },
      ),
      { numRuns: 300 },
    );
  });
});
