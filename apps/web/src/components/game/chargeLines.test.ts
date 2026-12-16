import {
  type Charge,
  cents,
  chargeStatuses,
  type LedgerEvent,
  type PlayerChargeStatus,
} from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { chargeLines, organizerIncomeLines } from "./chargeLines";

const game = { currency: "CNY", tableFee: { amount: cents(10000), minMinutes: 0 } } as const;
const fee = (playerId: string, waived = false): Charge => ({
  playerId,
  kind: "table_fee",
  amount: cents(10000),
  waived,
});
const wage: Charge = { playerId: "a", kind: "wage", amount: cents(2500), waived: false };

describe("organizerIncomeLines", () => {
  it("writes the table fee as its price times how many pay it", () => {
    const [wages, fees] = organizerIncomeLines(game, [wage, fee("a"), fee("b"), fee("c", true)]);
    expect(wages).toMatchObject({ label: "工资", amount: 2500 });
    expect(fees?.label).toMatch(/^台费 .*100.*\/人 × 2$/);
    expect(fees?.amount).toBe(20000);
  });

  it("shows a dash for what the organizer does not receive", () => {
    const lines = organizerIncomeLines(game, [wage, fee("a")], false);
    expect(lines.map((line) => line.amount)).toEqual([undefined, undefined]);
    expect(organizerIncomeLines({ currency: "CNY" }, [])[1]?.label).toBe("台费");
  });
});

describe("chargeLines for a paused player", () => {
  const MIN = 60_000;
  const priced = {
    currency: "CNY",
    wage: { hourly: cents(3000), unitMinutes: 1, rounding: "nearest" },
    tableFee: { amount: cents(5000), minMinutes: 0 },
    timer: { elapsedMs: 0, runningSince: 0, runs: [] },
  } as const;
  const meta = (id: string, minute: number) => ({
    id,
    organizerId: "me",
    gameId: "g",
    occurredAt: minute * MIN,
  });
  // A and B sit down together; A pauses 38 minutes in and is still paused
  const events: LedgerEvent[] = [
    { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
    { ...meta("e2", 0), type: "buy_in", playerId: "b", chips: 1000 },
    { ...meta("p1", 38), type: "seat_pause", playerId: "a" },
  ];
  const waiving = { disabled: false, onWaive: () => undefined, live: true };
  const linesAt = (minute: number, playerId: string, paused: boolean) => {
    const now = minute * MIN;
    const statuses = chargeStatuses(priced, events, { now, minuteOfDay: () => 0 });
    const charges = statuses.flatMap((status) => liveChargesOf(status));
    return chargeLines(priced, statuses, charges, playerId, { ...waiving, paused });
  };
  /** The charges a status comes to, as the page lists them. */
  const liveChargesOf = (status: PlayerChargeStatus): Charge[] => [
    ...status.wageParts.map((part) => ({
      playerId: status.playerId,
      kind: "wage" as const,
      amount: part.amount,
      waived: false,
    })),
    { playerId: status.playerId, kind: "table_fee", amount: status.tableFee, waived: false },
  ];

  it("stops the time sat and says so, while another player's time grows", () => {
    const [first] = linesAt(60, "a", true);
    const [later] = linesAt(70, "a", true);
    expect(first?.label).toBe("在桌 0:38:00 · 暂停中 · 计费 38分");
    expect(later?.label).toBe(first?.label);
    expect(linesAt(60, "b", false)[0]?.label).toBe("在桌 1:00:00 · 计费 1小时00分");
    expect(linesAt(70, "b", false)[0]?.label).toBe("在桌 1:10:00 · 计费 1小时10分");
  });

  it("keeps the wage so far still while paused", () => {
    const amounts = (minute: number) => linesAt(minute, "a", true).map((line) => line.amount);
    expect(amounts(70)).toEqual(amounts(60));
  });

  it("says nothing of a pause where the player is not paused", () => {
    expect(linesAt(60, "b", false)[0]?.label).not.toContain("暂停");
  });

  it("has no time line with no wage or table fee, paused or not", () => {
    expect(chargeLines({ currency: "CNY" }, [], [], "a", { ...waiving, paused: true })).toEqual([]);
  });
});

describe("chargeLines for a table fee that is not charged", () => {
  const meta = { organizerId: "me", gameId: "g", occurredAt: 0 };
  const events: LedgerEvent[] = [{ ...meta, id: "e1", type: "buy_in", playerId: "a", chips: 1000 }];
  const feeLine = (minMinutes: number, live: boolean) => {
    const priced = { currency: "CNY", tableFee: { amount: cents(10000), minMinutes } } as const;
    const statuses = chargeStatuses(priced, events, { now: 60_000, minuteOfDay: () => 0 });
    const waiving = { disabled: false, onWaive: () => undefined, live };
    return chargeLines(priced, statuses, [], "a", waiving).at(-1);
  };

  it("says the clock never started where the fee has no minimum time", () => {
    for (const live of [true, false]) {
      const line = feeLine(0, live);
      expect(line?.label).toMatch(/^台费 .*100.*\/人 · 未开始计时$/);
      expect(line?.amount).toBeUndefined();
    }
  });

  it("says how far the player is from a minimum time", () => {
    expect(feeLine(5, true)?.label).toMatch(/ · 未满 差 5 分$/);
    expect(feeLine(5, false)?.label).toMatch(/ · 未满 5 分钟$/);
  });
});
