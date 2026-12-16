import "fake-indexeddb/auto";

import {
  cents,
  deleteGame,
  type Game,
  INCOME_ITEMS,
  type LedgerEvent,
  ORGANIZER_COLLECTOR,
  ORGANIZER_PLAYER_ID,
  playerPayments,
  type Repository,
  transferReport,
} from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDexieRepository, createGuestDatabase } from "@/data/dexie-repository";
import { playedGames } from "./played-games";
import { incomeShown } from "./report-views";

// The books in use are not what is under test here
vi.mock("@/data", () => ({ repository: {} }));

const { currentSummaries } = await import("@/data/summaries");

const TODAY = "2026-11-30";

/** A settled game in which 阿安 wins 500 chips from 小白, with a table fee, collected by the organizer. */
const settledGame = (id: string, day: number): Game => ({
  id,
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "settled",
  createdAt: Date.UTC(2026, 10, day, 12),
  settledAt: Date.UTC(2026, 10, day, 16),
  timeZone: "Asia/Shanghai",
  collectorId: ORGANIZER_COLLECTOR,
  tableFee: { amount: cents(5000), minMinutes: 0 },
  timer: {
    elapsedMs: 4 * 3_600_000,
    runs: [{ from: Date.UTC(2026, 10, day, 12), to: Date.UTC(2026, 10, day, 16) }],
  },
});

const ledger = (game: Game): LedgerEvent[] =>
  (
    [
      ["buy_in", "a", 1000],
      ["buy_in", "b", 1000],
      ["buy_in", ORGANIZER_PLAYER_ID, 1000],
      ["cash_out", "a", 1500],
      ["cash_out", "b", 500],
      ["cash_out", ORGANIZER_PLAYER_ID, 1000],
    ] as const
  ).map(
    ([type, playerId, chips], i) =>
      ({
        id: `${game.id}-${i}`,
        organizerId: "me",
        gameId: game.id,
        occurredAt: game.createdAt + (i + 1) * 60_000,
        type,
        playerId,
        chips,
      }) as LedgerEvent,
  );

const player = (id: string, name: string) => ({
  id,
  organizerId: "me",
  name,
  initials: name,
  createdAt: 1,
});

/*
 * 收益, 转账, a player's page and 我的 read the summaries that `currentSummaries` gives. A deleted
 * settled game has none, so none of them counts it (ADR 0060).
 */
describe("the reports, once a settled game is deleted", () => {
  const kept = settledGame("kept", 20);
  const gone = settledGame("gone", 28);
  let db: ReturnType<typeof createGuestDatabase>;
  let books: Repository;

  beforeEach(async () => {
    db = createGuestDatabase(`deleted-${crypto.randomUUID()}`);
    books = createDexieRepository(db, "me");
    await books.players.save(player("a", "阿安"));
    await books.players.save(player("b", "小白"));
    for (const game of [kept, gone]) {
      await books.games.save(game);
      await books.ledger.appendAll(ledger(game));
    }
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  /** The summaries before the deletion and after it, read as the reports read them. */
  async function beforeAndAfter() {
    const before = await currentSummaries(books);
    await books.games.save(deleteGame(gone, Date.UTC(2026, 10, 29)));
    const after = await currentSummaries(books);
    return { before, after };
  }

  it("leaves it out of 收益: its income no longer counts", async () => {
    const { before, after } = await beforeAndAfter();
    const income = (summaries: typeof before) =>
      incomeShown(summaries, { period: "all" }, INCOME_ITEMS, TODAY).report;
    const goneIncome = before.find(({ id }) => id === "gone")?.income.tableFee ?? 0;
    expect(goneIncome).toBeGreaterThan(0);
    expect(income(before).games).toHaveLength(2);
    expect(income(after).games.map(({ summary }) => summary.id)).toEqual(["kept"]);
    expect(income(after).total).toBe(income(before).total - goneIncome);
  });

  it("leaves its transfers out of 转账", async () => {
    const { before, after } = await beforeAndAfter();
    const open = (summaries: typeof before) =>
      transferReport(summaries, { currency: "CNY", state: "open" });
    expect(open(before).parties.find(({ partyId }) => partyId === "a")?.games).toBe(2);
    expect(open(after).parties.find(({ partyId }) => partyId === "a")?.games).toBe(1);
    expect(open(after).fromOrganizer).toBe(open(before).fromOrganizer / 2);
    expect(open(after).toOrganizer).toBe(open(before).toOrganizer / 2);
  });

  it("leaves it out of a player's games and what they owe or are owed", async () => {
    const { before, after } = await beforeAndAfter();
    const played = (summaries: typeof before) =>
      summaries.filter((s) => s.players.some((p) => p.playerId === "b")).map(({ id }) => id);
    expect(played(before).toSorted()).toEqual(["gone", "kept"]);
    expect(played(after)).toEqual(["kept"]);
    const owes = (summaries: typeof before) => playerPayments(summaries, "b", "CNY").owesCount;
    expect(owes(after)).toBe(owes(before) - 1);
  });

  it("leaves it out of the host's own games on 我的", async () => {
    const { before, after } = await beforeAndAfter();
    const own = (summaries: typeof before) =>
      playedGames(summaries, [], new Set(["me"])).map(({ gameId }) => gameId);
    expect(own(before).toSorted()).toEqual(["gone", "kept"]);
    expect(own(after)).toEqual(["kept"]);
  });
});
