import {
  cents,
  type Game,
  gameSummary,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  netOf,
  type PlayerGameView,
  playerGameView,
  settleBooks,
} from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { copyLines, rowLines } from "./copyLines";

const MIN = 60_000;
const SETTLED_AT = 240 * MIN;
const clock = { now: SETTLED_AT, minuteOfDay: () => 0 };

const RULE = {
  oddsHundredths: Array.from({ length: 20 }, (_, i) => 3000 - i * 100),
  tieOuts: "include" as const,
  refundPremium: false,
};

/** 1 chip is 1 yuan, with wages and a table fee, insurance, and the difference split. */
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
  settledAt: SETTLED_AT,
  timer: { elapsedMs: SETTLED_AT, runs: [{ from: 0, to: SETTLED_AT }] },
  timeZone: "Asia/Shanghai",
  wage: { hourly: cents(2500), unitMinutes: 15, rounding: "up" },
  tableFee: { amount: cents(5000), minMinutes: 30 },
  insurance: RULE,
  insuranceOwner: "a",
  imbalanceHandling: "split",
  insuranceInSplit: true,
  // A is let off the whole wage
  waivedCharges: [{ playerId: "a", kind: "wage", part: "base" }],
};

const meta = (id: string, minute: number) => ({
  id,
  organizerId: "me",
  gameId: "g",
  occurredAt: minute * MIN,
});
/** 100 more chips are cashed out than bought, split by win or loss with the insurance seat in it. */
const events: LedgerEvent[] = [
  { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
  { ...meta("e2", 0), type: "buy_in", playerId: "b", chips: 1000 },
  { ...meta("e3", 0), type: "buy_in", playerId: INSURANCE_PLAYER_ID, chips: 1000 },
  { ...meta("e4", 60), type: "cash_out", playerId: "a", chips: 1400 },
  { ...meta("e5", 60), type: "cash_out", playerId: "b", chips: 500 },
  { ...meta("e6", 130), type: "cash_out", playerId: INSURANCE_PLAYER_ID, chips: 1200 },
];
const summary = gameSummary(game, events, { clock, day: "2026-11-29" });
const books = settleBooks(game, events, clock);
const copyOf = (playerId: string): PlayerGameView => {
  const copy = playerGameView(game, summary, { events, clock }, playerId, new Map());
  if (!copy) throw new Error(`No copy of ${playerId}`);
  return copy;
};

/** The lines without their switches' handlers, which are made anew each time. */
const shown = (lines: ReturnType<typeof copyLines>) =>
  lines.map(({ waiver, ...line }) => ({ ...line, waived: waiver?.waived }));

describe("a player's lines from their copy of the game", () => {
  it("are the settlement page's: charges, then the split, then the insurance and its share", () => {
    const a = copyOf("a");
    const base = netOf(books.chipNets, "a");
    const share = netOf(books.outcome.nets, "a") - base;
    const insuranceBefore = netOf(books.chipNets, INSURANCE_PLAYER_ID);
    const insuranceShare =
      netOf(books.outcome.nets, INSURANCE_PLAYER_ID) - netOf(books.chipNets, INSURANCE_PLAYER_ID);
    expect(share).not.toBe(0);
    expect(insuranceShare).not.toBe(0);

    const lines = shown(copyLines(a));
    // The time at the table, the wage let off, the table fee
    expect(lines.slice(0, 3).map(({ key, waived }) => [key, waived])).toEqual([
      ["time", undefined],
      ["wage-base", true],
      ["table_fee-", false],
    ]);
    expect(lines.slice(3)).toEqual([
      {
        key: "split",
        label: t.gamePages.settlement.splitTheDifference,
        amount: share,
        tone: "adjustment",
        group: t.gamePages.settlement.share,
        waived: undefined,
      },
      {
        key: "insurance",
        label: t.common.insurance,
        amount: insuranceBefore,
        tone: "adjustment",
        group: t.common.insurance,
        waived: undefined,
      },
      {
        key: `split-${INSURANCE_PLAYER_ID}`,
        label: t.gamePages.settlement.splitTheDifferenceInsurance,
        amount: insuranceShare,
        tone: "adjustment",
        group: t.gamePages.settlement.share,
        waived: false,
      },
    ]);
  });

  it("has every switch in its state and none to switch", () => {
    for (const line of copyLines(copyOf("a"))) {
      if (line.waiver) {
        expect(line.waiver.disabled).toBe(true);
        expect(line.waiver.locked).toBeFalsy();
      }
    }
  });

  it("add up to the row the host's summary has for the player", () => {
    for (const playerId of ["a", "b"]) {
      const copy = copyOf(playerId);
      const counted = copyLines(copy)
        .filter((line) => !line.note && !line.waiver?.waived)
        .reduce((total, line) => total + (line.amount ?? 0), 0);
      expect(copy.result.chipNet + counted).toBe(copy.result.total);
    }
  });

  it("are the row's figures alone, with no switch, for a copy written without its lines", () => {
    const { record: _r, charges: _c, chargeStatus: _s, insurance: _i, ...rest } = copyOf("a");
    const bare: PlayerGameView = { ...rest, linesLeftOut: true };
    const lines = rowLines(bare);
    expect(lines.every((line) => line.waiver === undefined)).toBe(true);
    expect(lines.map(({ key, amount }) => [key, amount])).toEqual([
      ["table_fee", -bare.result.tableFee],
      ["split", bare.result.share],
      ["insurance", bare.result.insurance],
    ]);
    // The wage was let off: a figure of nothing has no line
    expect(bare.result.wage).toBe(0);
  });
});
