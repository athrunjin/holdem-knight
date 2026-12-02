import {
  cents,
  type Game,
  gameSummary,
  type LedgerEvent,
  playerGameView,
  settleBooks,
} from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { buyInRecordFrom, buyInRecordOf } from "./BuyInRecord";
import { chargeLines } from "./chargeLines";

const MIN = 60_000;
const game: Game = {
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  handChips: 1000,
  status: "settled",
  createdAt: 0,
  settledAt: 240 * MIN,
  timer: { elapsedMs: 240 * MIN, runs: [{ from: 0, to: 240 * MIN }] },
  wage: {
    hourly: cents(2500),
    unitMinutes: 15,
    rounding: "up",
    afterStartSegments: [{ afterHours: 1, hourly: cents(4000) }],
  },
  tableFee: { amount: cents(5000), minMinutes: 30 },
  // Let off the second rate only, and B off the table fee
  waivedCharges: [
    { playerId: "a", kind: "wage", part: "after-1" },
    { playerId: "b", kind: "table_fee" },
  ],
};
const meta = (id: string, minute: number) => ({
  id,
  organizerId: "me",
  gameId: "g",
  occurredAt: minute * MIN,
});
/** A and B sit down together; A tops up 3, hands 2 back, steps away and back, then leaves. */
const events: LedgerEvent[] = [
  { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
  { ...meta("e2", 0), type: "buy_in", playerId: "b", chips: 1000 },
  { ...meta("e3", 10), type: "rebuy", playerId: "a", chips: 3000 },
  { ...meta("e4", 20), type: "reversal", reversedEventId: "e3" },
  { ...meta("e5", 20), type: "rebuy", playerId: "a", chips: 1000 },
  { ...meta("e6", 30), type: "stack_set", playerId: "a", chips: 2500 },
  { ...meta("e7", 40), type: "cash_out", playerId: "a", chips: 2500 },
  { ...meta("e8", 50), type: "reversal", reversedEventId: "e7" },
  { ...meta("e9", 70), type: "cash_out", playerId: "b", chips: 400 },
  { ...meta("e10", 150), type: "cash_out", playerId: "a", chips: 3600 },
];
const clock = { now: 240 * MIN, minuteOfDay: () => 0 };
const summary = gameSummary(game, events, { clock, day: "2026-11-29" });
const copyOf = (playerId: string) => {
  const copy = playerGameView(game, summary, { events, clock }, playerId, new Map());
  if (!copy) throw new Error(`No copy of ${playerId}`);
  return copy;
};

describe("a player's card from their copy of the game", () => {
  it("has the Buy-in record the ledger gives", () => {
    for (const playerId of ["a", "b"]) {
      const fromLedger = buyInRecordOf(game, events, playerId);
      expect(buyInRecordFrom(game, copyOf(playerId).record ?? [])).toEqual(fromLedger);
    }
    expect(buyInRecordOf(game, events, "a").rows.map((row) => row.action)).toEqual([
      "sit",
      "add",
      "back",
      "away",
      "return",
    ]);
  });

  it("has the charge lines the settlement page builds, the ones let off among them", () => {
    const { statuses, charges } = settleBooks(game, events, clock);
    const waiving = { disabled: false, locked: true, onWaive: () => undefined };
    // The boxes' handlers are made anew each time, so the lines are compared without them
    const shown = (lines: ReturnType<typeof chargeLines>) =>
      lines.map(({ waiver, ...line }) => ({ ...line, waived: waiver?.waived }));
    for (const playerId of ["a", "b"]) {
      const copy = copyOf(playerId);
      const own = copy.chargeStatus ? [{ playerId, ...copy.chargeStatus }] : [];
      const lines = chargeLines(
        game,
        own,
        (copy.charges ?? []).map((charge) => ({ playerId, ...charge })),
        playerId,
        waiving,
      );
      expect(shown(lines)).toEqual(shown(chargeLines(game, statuses, charges, playerId, waiving)));
    }
    expect(shown(chargeLines(game, statuses, charges, "a", waiving)).map((l) => l.waived)).toEqual([
      undefined,
      false,
      true,
      false,
    ]);
  });
});

describe("a player's pauses in their Buy-in record", () => {
  const { settledAt: _settledAt, ...unsettled } = game;
  const open: Game = { ...unsettled, status: "open" };
  /** B pauses and resumes; A's pause is undone, then A pauses again and leaves while paused. */
  const paused: LedgerEvent[] = [
    { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
    { ...meta("e2", 0), type: "buy_in", playerId: "b", chips: 1000 },
    { ...meta("p1", 30), type: "seat_pause", playerId: "b" },
    { ...meta("p2", 50), type: "seat_resume", playerId: "b" },
    { ...meta("p3", 60), type: "seat_pause", playerId: "a" },
    { ...meta("p4", 61), type: "reversal", reversedEventId: "p3" },
    { ...meta("p5", 70), type: "rebuy", playerId: "a", chips: 1000 },
    { ...meta("p6", 80), type: "seat_pause", playerId: "a" },
    { ...meta("p7", 90), type: "cash_out", playerId: "a", chips: 2000 },
  ];

  it("lists each pause and resume with its time, and moves no Buy-in", () => {
    const { rows, held, timesBought } = buyInRecordOf(open, paused, "b");
    expect(rows.map(({ action, at }) => [action, at / MIN])).toEqual([
      ["sit", 0],
      ["pause", 30],
      ["resume", 50],
    ]);
    expect(rows.filter((row) => row.action !== "sit").every((row) => row.total === undefined)).toBe(
      true,
    );
    expect({ held, timesBought }).toEqual({ held: 1000, timesBought: 1 });
  });

  it("shows an undone pause as undone, and still counts the Buy-ins as before", () => {
    const { rows, held, left, timesBought } = buyInRecordOf(open, paused, "a");
    expect(rows.map((row) => row.action)).toEqual(["sit", "pause", "pauseUndo", "add", "pause"]);
    expect({ held, timesBought }).toEqual({ held: 2000, timesBought: 2 });
    expect(left).toEqual({ chips: 2000, at: 90 * MIN });
  });

  it("reads a leave followed by an undone pause and a return as stepping away", () => {
    const away: LedgerEvent[] = [
      { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
      { ...meta("p1", 10), type: "seat_pause", playerId: "a" },
      { ...meta("c1", 20), type: "cash_out", playerId: "a", chips: 1000 },
      { ...meta("p2", 25), type: "reversal", reversedEventId: "p1" },
      { ...meta("r1", 30), type: "reversal", reversedEventId: "c1" },
    ];
    const { rows, left } = buyInRecordOf(open, away, "a");
    expect(rows.map((row) => row.action)).toEqual(["sit", "pause", "away", "pauseUndo", "return"]);
    expect(left).toBeUndefined();
  });
});
