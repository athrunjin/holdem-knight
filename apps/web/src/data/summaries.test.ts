import "fake-indexeddb/auto";

import {
  cents,
  type Game,
  type LedgerEvent,
  markTransfers,
  ORGANIZER_COLLECTOR,
  ORGANIZER_PLAYER_ID,
  type Repository,
  reviseGame,
} from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDexieRepository, createGuestDatabase } from "./dexie-repository";

// The books in use are not what is under test here
vi.mock(".", () => ({ repository: {} }));

const { currentSummaries } = await import("./summaries");

const game: Game = {
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "settled",
  createdAt: Date.UTC(2026, 10, 21, 15, 30),
  settledAt: Date.UTC(2026, 10, 21, 20),
  timeZone: "Asia/Shanghai",
  tableFee: { amount: cents(5000), minMinutes: 0 },
  timer: {
    elapsedMs: 4 * 3_600_000,
    runs: [{ from: Date.UTC(2026, 10, 21, 16), to: Date.UTC(2026, 10, 21, 20) }],
  },
};

const event = (id: string, type: "buy_in" | "cash_out", playerId: string, chips: number) =>
  ({
    id,
    organizerId: "me",
    gameId: "g",
    occurredAt: game.createdAt + (type === "buy_in" ? 3_600_000 : 7_200_000),
    type,
    playerId,
    chips,
  }) as LedgerEvent;

const events = [
  event("e1", "buy_in", "a", 1000),
  event("e2", "buy_in", "b", 1000),
  event("e3", "cash_out", "a", 1500),
  event("e4", "cash_out", "b", 500),
];

const player = (id: string, name: string) => ({
  id,
  organizerId: "me",
  name,
  initials: name,
  createdAt: 1,
});

describe("currentSummaries", () => {
  let db: ReturnType<typeof createGuestDatabase>;
  let books: Repository;

  beforeEach(async () => {
    db = createGuestDatabase(`summaries-${crypto.randomUUID()}`);
    books = createDexieRepository(db, "me");
    await books.games.save(game);
    await books.ledger.appendAll(events);
    await books.players.save(player("a", "阿安"));
    await books.players.save(player("b", "小白"));
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it("makes and keeps the summary of a settled game that has none", async () => {
    const [summary] = await currentSummaries(books);
    expect(summary).toMatchObject({
      id: "g",
      // 23:30 in Shanghai, the day before it is there in UTC+11 and the same day in UTC
      day: "2026-11-21",
      income: { rake: 0, insurance: 0, wage: 0, tableFee: 10000 },
      playerCount: 2,
    });
    expect(await books.gameSummaries.list()).toEqual([summary]);
  });

  it("reads the ledger only for a game whose summary is missing or out of date", async () => {
    await currentSummaries(books);
    const listByGame = vi.spyOn(books.ledger, "listByGame");
    await currentSummaries(books);
    expect(listByGame).not.toHaveBeenCalled();

    const paid = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
    await books.games.save(markTransfers(game, [paid], true));
    const [summary] = await currentSummaries(books);
    expect(listByGame).toHaveBeenCalledTimes(1);
    expect(summary?.transfers).toContainEqual({ ...paid, done: true });
  });

  it("writes the players' copies of a settled game with its summary, the host's own record left out", async () => {
    await books.players.save(player(ORGANIZER_PLAYER_ID, "老王"));
    await books.ledger.appendAll([
      event("e5", "buy_in", ORGANIZER_PLAYER_ID, 1000),
      event("e6", "cash_out", ORGANIZER_PLAYER_ID, 1000),
    ]);
    const [summary] = await currentSummaries(books);
    const views = await books.playerViews.list();
    expect(views.map((v) => v.playerId).toSorted()).toEqual(["a", "b"]);
    for (const view of views) {
      expect(view.basis).toBe(summary?.basis);
      expect(view.result).toEqual(summary?.players.find((p) => p.playerId === view.playerId));
    }
    // A table fee goes through the host, named as their own record is
    expect(views.find((v) => v.playerId === "b")?.transfers).toEqual([
      expect.objectContaining({ direction: "pay", with: "organizer", withName: "老王" }),
    ]);
  });

  it("writes the copies of a game whose summary is kept but which has none, as after the deploy", async () => {
    await currentSummaries(books);
    await books.playerViews.remove("g");
    const listByGame = vi.spyOn(books.ledger, "listByGame");
    const save = vi.spyOn(books.gameSummaries, "save");
    await currentSummaries(books);
    // From the summary kept, which stays as it is, and the game's ledger read once
    expect(save).not.toHaveBeenCalled();
    expect(listByGame).toHaveBeenCalledTimes(1);
    expect(await books.playerViews.list()).toHaveLength(2);
  });

  it("holds each player's record and charges in their copy", async () => {
    await currentSummaries(books);
    const a = (await books.playerViews.list()).find((v) => v.playerId === "a");
    expect(a?.record?.map(({ id, kind, chips }) => [id, kind, chips])).toEqual([
      ["e1", "buy_in", 1000],
      ["e3", "cash_out", 1500],
    ]);
    expect(a?.charges).toEqual([{ kind: "table_fee", amount: 5000, waived: false }]);
    expect(a?.chargeStatus).toMatchObject({ seatedMs: 3_600_000, tableFee: 5000 });
    expect(a?.result.tableFee).toBe(5000);
    expect(JSON.stringify(a)).not.toMatch(/"e2"|"e4"|"b"/);
  });

  it("writes again the copies written before they held the record, and only once", async () => {
    await currentSummaries(books);
    const current = await books.playerViews.list();
    // As copies written before this were kept, for a game settled before it
    const old = current.map(({ record: _, chargeStatus: __, charges: ___, ...view }) => view);
    await books.playerViews.replace("g", old);
    const save = vi.spyOn(books.gameSummaries, "save");
    const replace = vi.spyOn(books.playerViews, "replace");

    await currentSummaries(books);
    expect(save).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
    const sorted = (views: readonly { playerId: string }[]) =>
      views.toSorted((x, y) => x.playerId.localeCompare(y.playerId));
    expect(sorted(await books.playerViews.list())).toEqual(sorted(current));

    // Current now, so they are not written again
    await currentSummaries(books);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("writes the copies again with their summary, and not for a name changed alone", async () => {
    await currentSummaries(books);
    const replace = vi.spyOn(books.playerViews, "replace");

    await books.players.save(player("a", "安哥"));
    await currentSummaries(books);
    expect(replace).not.toHaveBeenCalled();

    const paid = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
    await books.games.save(markTransfers(game, [paid], true));
    await currentSummaries(books);
    expect(replace).toHaveBeenCalledTimes(1);
    const view = (await books.playerViews.list()).find((v) => v.playerId === "b");
    expect(view?.transfers).toEqual([expect.objectContaining({ done: true })]);
    const named = (await books.playerViews.list()).find((v) => v.playerId === "a");
    expect(named?.name).toBe("安哥");
  });

  it("makes no copy for a player the books have no record of, and takes the rest as current", async () => {
    await books.ledger.appendAll([
      event("e7", "buy_in", "c", 100),
      event("e8", "cash_out", "c", 100),
    ]);
    await currentSummaries(books);
    expect((await books.playerViews.list()).map((v) => v.playerId).toSorted()).toEqual(["a", "b"]);
    const replace = vi.spyOn(books.playerViews, "replace");
    await currentSummaries(books);
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the summaries when the copies cannot be read or written", async () => {
    vi.spyOn(books.playerViews, "list").mockRejectedValue(new Error("gone"));
    expect(await currentSummaries(books)).toHaveLength(1);
    vi.restoreAllMocks();
    vi.spyOn(books.playerViews, "replace").mockRejectedValue(new Error("full"));
    expect(await currentSummaries(books)).toHaveLength(1);
    vi.restoreAllMocks();
    // Made the next time the summaries are brought up to date
    await currentSummaries(books);
    expect(await books.playerViews.list()).toHaveLength(2);
  });

  it("drops the summary of a game whose results were opened again", async () => {
    await currentSummaries(books);
    await books.games.save(reviseGame(game));
    expect(await currentSummaries(books)).toEqual([]);
    expect(await books.gameSummaries.list()).toEqual([]);
    expect(await books.playerViews.list()).toEqual([]);
  });
});
