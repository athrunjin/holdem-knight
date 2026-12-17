import "fake-indexeddb/auto";

import {
  cents,
  deleteGame,
  type Game,
  type LedgerEvent,
  markTransfers,
  ORGANIZER_COLLECTOR,
  ORGANIZER_PLAYER_ID,
  type Repository,
  reviseGame,
  viewBasis,
} from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDexieRepository, createGuestDatabase } from "./dexie-repository";

// The books in use are not what is under test here
vi.mock(".", () => ({ repository: {} }));

const { currentSummaries, followGame, viewsFollowed, writeTransferMarks } = await import(
  "./summaries"
);

/** The summaries, then the copies, which follow on their own, once they have. */
const refreshed = async (books: Parameters<typeof currentSummaries>[0]) => {
  const summaries = await currentSummaries(books);
  await viewsFollowed(books);
  return summaries;
};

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

const meta = (id: string, occurredAt: number) => ({
  id,
  organizerId: "me",
  gameId: "g",
  occurredAt,
});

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
    const [summary] = await refreshed(books);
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
    await refreshed(books);
    const listByGame = vi.spyOn(books.ledger, "listByGame");
    await refreshed(books);
    expect(listByGame).not.toHaveBeenCalled();

    const paid = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
    await books.games.save(markTransfers(game, [paid], true));
    const [summary] = await refreshed(books);
    // Once for the summary, then once more for its copies, when their turn comes
    expect(listByGame).toHaveBeenCalledTimes(2);
    expect(summary?.transfers).toContainEqual({ ...paid, done: true });
  });

  it("gives the summaries without waiting for the players' copies", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const replace = books.playerViews.replace.bind(books.playerViews);
    vi.spyOn(books.playerViews, "replace").mockImplementation(async (id, views) => {
      await held;
      return replace(id, views);
    });
    // Answers while the copies are still held up
    expect(await currentSummaries(books)).toHaveLength(1);
    expect(await books.playerViews.list()).toEqual([]);
    release();
    await viewsFollowed(books);
    expect(await books.playerViews.list()).toHaveLength(2);
  });

  it("does not leave behind a game whose copies went out of date while they were followed", async () => {
    await refreshed(books);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const replace = books.playerViews.replace.bind(books.playerViews);
    const spy = vi.spyOn(books.playerViews, "replace").mockImplementation(async (id, views) => {
      await held;
      return replace(id, views);
    });
    // A run under way, held at the copies of one game
    await books.playerViews.remove("g");
    await currentSummaries(books);
    // Meanwhile a transfer is marked, which the run under way has not seen
    const paid = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
    await books.games.save(markTransfers(game, [paid], true));
    await currentSummaries(books);
    release();
    await viewsFollowed(books);
    expect(spy).toHaveBeenCalledTimes(2);
    const b = (await books.playerViews.list()).find((v) => v.playerId === "b");
    expect(b?.transfers).toEqual([expect.objectContaining({ done: true })]);
  });

  it("writes the players' copies of a settled game with its summary, the host's own record left out", async () => {
    await books.players.save(player(ORGANIZER_PLAYER_ID, "老王"));
    await books.ledger.appendAll([
      event("e5", "buy_in", ORGANIZER_PLAYER_ID, 1000),
      event("e6", "cash_out", ORGANIZER_PLAYER_ID, 1000),
    ]);
    const [summary] = await refreshed(books);
    const views = await books.playerViews.list();
    expect(views.map((v) => v.playerId).toSorted()).toEqual(["a", "b"]);
    for (const view of views) {
      expect(view.basis).toBe(summary && viewBasis(summary));
      expect(view.result).toEqual(summary?.players.find((p) => p.playerId === view.playerId));
    }
    // A table fee goes through the host, named as their own record is
    expect(views.find((v) => v.playerId === "b")?.transfers).toEqual([
      expect.objectContaining({ direction: "pay", with: "organizer", withName: "老王" }),
    ]);
  });

  it("writes the copies of a game whose summary is kept but which has none, as after the deploy", async () => {
    await refreshed(books);
    await books.playerViews.remove("g");
    const listByGame = vi.spyOn(books.ledger, "listByGame");
    const save = vi.spyOn(books.gameSummaries, "save");
    await refreshed(books);
    // From the summary kept, which stays as it is, and the game's ledger read once
    expect(save).not.toHaveBeenCalled();
    expect(listByGame).toHaveBeenCalledTimes(1);
    expect(await books.playerViews.list()).toHaveLength(2);
  });

  it("writes copies that hold their summary's basis as it stands again, once, and not the summary", async () => {
    const [summary] = await refreshed(books);
    const written = await books.playerViews.list();
    await books.playerViews.replace(
      "g",
      written.map((view) => ({ ...view, basis: summary?.basis ?? "" })),
    );
    const save = vi.spyOn(books.gameSummaries, "save");
    const replace = vi.spyOn(books.playerViews, "replace");
    await refreshed(books);
    await refreshed(books);
    expect(save).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(await books.playerViews.list()).toEqual(written);
  });

  it("holds each player's record and charges in their copy", async () => {
    await refreshed(books);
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
    await refreshed(books);
    const current = await books.playerViews.list();
    // As copies written before this were kept, for a game settled before it
    const old = current.map(({ record: _, chargeStatus: __, charges: ___, ...view }) => view);
    await books.playerViews.replace("g", old);
    const save = vi.spyOn(books.gameSummaries, "save");
    const replace = vi.spyOn(books.playerViews, "replace");

    await refreshed(books);
    expect(save).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
    const sorted = (views: readonly { playerId: string }[]) =>
      views.toSorted((x, y) => x.playerId.localeCompare(y.playerId));
    expect(sorted(await books.playerViews.list())).toEqual(sorted(current));

    // Current now, so they are not written again
    await refreshed(books);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("writes again the copies written before they held the table's figures, marked ones too", async () => {
    await refreshed(books);
    const current = await books.playerViews.list();
    expect(current.every((view) => view.tableBoughtChips !== undefined)).toBe(true);
    // One without the two figures, and one marked as written without its lines and without them
    const old = current.map(({ tableBoughtChips: _, differenceChips: __, ...view }, i) =>
      i === 0
        ? (({ record: ___, chargeStatus: ____, charges: _____, ...bare }) => ({
            ...bare,
            linesLeftOut: true as const,
          }))(view)
        : view,
    );
    await books.playerViews.replace("g", old);
    const replace = vi.spyOn(books.playerViews, "replace");

    await refreshed(books);
    expect(replace).toHaveBeenCalledTimes(1);
    const sorted = (views: readonly { playerId: string }[]) =>
      views.toSorted((x, y) => x.playerId.localeCompare(y.playerId));
    expect(sorted(await books.playerViews.list())).toEqual(sorted(current));

    await refreshed(books);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("writes the copies again with their summary, and not for a name changed alone", async () => {
    await refreshed(books);
    const replace = vi.spyOn(books.playerViews, "replace");

    await books.players.save(player("a", "安哥"));
    await refreshed(books);
    expect(replace).not.toHaveBeenCalled();

    const paid = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
    await books.games.save(markTransfers(game, [paid], true));
    await refreshed(books);
    expect(replace).toHaveBeenCalledTimes(1);
    const view = (await books.playerViews.list()).find((v) => v.playerId === "b");
    expect(view?.transfers).toEqual([expect.objectContaining({ done: true })]);
    const named = (await books.playerViews.list()).find((v) => v.playerId === "a");
    expect(named?.name).toBe("安哥");
  });

  it("names namesakes in the copies as the settlement page does", async () => {
    await books.players.save(player("a", "小白"));
    const collected = { ...game, collectorId: "a" };
    await books.games.save(collected);
    await refreshed(books);
    const views = await books.playerViews.list();
    expect(views.map(({ playerId, name }) => [playerId, name]).toSorted()).toEqual([
      ["a", "小白"],
      ["b", "小白_1"],
    ]);
    // A collects, so the two pay each other
    const others = (id: string) =>
      views.find((v) => v.playerId === id)?.transfers.flatMap((t) => t.withName ?? []);
    expect(others("a")).toContain("小白_1");
    expect(others("b")).toEqual(["小白"]);
  });

  it("makes no copy for a player the books have no record of, and takes the rest as current", async () => {
    await books.ledger.appendAll([
      event("e7", "buy_in", "c", 100),
      event("e8", "cash_out", "c", 100),
    ]);
    await refreshed(books);
    expect((await books.playerViews.list()).map((v) => v.playerId).toSorted()).toEqual(["a", "b"]);
    const replace = vi.spyOn(books.playerViews, "replace");
    await refreshed(books);
    expect(replace).not.toHaveBeenCalled();
  });

  it("writes a player's copy without lines that do not add up, marked, and does not try again", async () => {
    // A reversal and a larger buy for A in one change, which the record has no entry for
    const at = game.createdAt + 5_400_000;
    const odd: LedgerEvent[] = [
      { ...meta("e5", at), type: "reversal", reversedEventId: "e1" },
      { ...meta("e6", at), type: "buy_in", playerId: "a", chips: 3000 },
    ];
    await books.ledger.appendAll(odd);
    const save = vi.spyOn(books.gameSummaries, "save");
    const replace = vi.spyOn(books.playerViews, "replace");
    await followGame(game, [...events, ...odd], books);

    expect(save).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    const written = replace.mock.calls[0]?.[1] ?? [];
    const a = written.find((v) => v.playerId === "a");
    expect(a?.linesLeftOut).toBe(true);
    expect(a).not.toHaveProperty("record");
    expect(a?.result.boughtChips).toBe(3000);
    const b = written.find((v) => v.playerId === "b");
    expect(b).not.toHaveProperty("linesLeftOut");
    expect(b?.record).toHaveLength(2);

    // Current for its summary, so the next refresh leaves it
    await refreshed(books);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  describe("a game settled without its time", () => {
    const start = Date.UTC(2026, 10, 22, 12);
    // Its clock still runs and B is still at the table, so B's wages go on with the clock's now
    const { settledAt: _, tableFee: __, ...rest } = game;
    const untimed: Game = {
      ...rest,
      id: "u",
      createdAt: start,
      wage: { hourly: cents(2500), unitMinutes: 1, rounding: "nearest" },
      timer: { elapsedMs: 0, runs: [], runningSince: start },
    };
    const untimedEvents: LedgerEvent[] = [
      { ...meta("u1", start), gameId: "u", type: "buy_in", playerId: "a", chips: 1000 },
      { ...meta("u2", start), gameId: "u", type: "buy_in", playerId: "b", chips: 1000 },
      {
        ...meta("u3", start + 3_600_000),
        gameId: "u",
        type: "cash_out",
        playerId: "a",
        chips: 900,
      },
    ];

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(start + 2 * 3_600_000);
      await books.games.save(untimed);
      await books.ledger.appendAll(untimedEvents);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("cuts its copies by its summary's clock, and later marks the ones another clock moves", async () => {
      await refreshed(books);
      const copies = (await books.playerViews.list()).filter((v) => v.gameId === "u");
      expect(copies.map((v) => v.linesLeftOut)).toEqual([undefined, undefined]);
      // Copies from before this, then the books read an hour on
      const old = copies.map(({ record: _, chargeStatus: __, charges: ___, ...view }) => view);
      await books.playerViews.replace("u", old);
      vi.setSystemTime(start + 3 * 3_600_000);
      const save = vi.spyOn(books.gameSummaries, "save");
      const replace = vi.spyOn(books.playerViews, "replace");

      await refreshed(books);
      expect(save).not.toHaveBeenCalled();
      expect(replace).toHaveBeenCalledTimes(1);
      const written = replace.mock.calls[0]?.[1] ?? [];
      // B's wages by now are not the summary's; A left before either time
      expect(written.find((v) => v.playerId === "b")?.linesLeftOut).toBe(true);
      expect(written.find((v) => v.playerId === "a")?.charges).toHaveLength(1);

      vi.setSystemTime(start + 4 * 3_600_000);
      await refreshed(books);
      expect(replace).toHaveBeenCalledTimes(1);
    });
  });

  it("writes the copies of many games one after another, and once for two pages together", async () => {
    for (const id of ["g2", "g3"]) {
      await books.games.save({ ...game, id });
      await books.ledger.appendAll(events.map((e) => ({ ...e, id: `${id}-${e.id}`, gameId: id })));
    }
    await refreshed(books);
    for (const id of ["g", "g2", "g3"]) await books.playerViews.remove(id);

    const read = books.ledger.listByGame.bind(books.ledger);
    let reading = 0;
    let most = 0;
    vi.spyOn(books.ledger, "listByGame").mockImplementation(async (gameId) => {
      reading += 1;
      most = Math.max(most, reading);
      await new Promise((resolve) => setTimeout(resolve, 5));
      reading -= 1;
      return read(gameId);
    });
    const replace = vi.spyOn(books.playerViews, "replace");

    await Promise.all([currentSummaries(books), currentSummaries(books)]);
    await viewsFollowed(books);
    expect(most).toBe(1);
    expect(replace.mock.calls.map(([id]) => id).toSorted()).toEqual(["g", "g2", "g3"]);
    expect(await books.playerViews.list()).toHaveLength(6);
  });

  it("shows the summaries when the copies cannot be read or written", async () => {
    vi.spyOn(books.playerViews, "list").mockRejectedValue(new Error("gone"));
    expect(await refreshed(books)).toHaveLength(1);
    vi.restoreAllMocks();
    vi.spyOn(books.playerViews, "replace").mockRejectedValue(new Error("full"));
    expect(await refreshed(books)).toHaveLength(1);
    vi.restoreAllMocks();
    // Made the next time the summaries are brought up to date
    await refreshed(books);
    expect(await books.playerViews.list()).toHaveLength(2);
  });

  describe("a settled game whose ledger is added to later", () => {
    const late = (id: string, type: "buy_in" | "cash_out", playerId: string, chips: number) => ({
      ...event(id, type, playerId, chips),
      occurredAt: game.createdAt + 7_300_000,
    });
    const chipsOf = async () =>
      (await books.playerViews.list())
        .map(({ playerId, result }) => [playerId, result.boughtChips, result.cashedOutChips])
        .toSorted();

    it("has its summary and copies made again where the books still give a result", async () => {
      await refreshed(books);
      await books.ledger.appendAll([
        late("l1", "buy_in", "a", 200),
        late("l2", "cash_out", "a", 200),
      ] as LedgerEvent[]);
      const [summary] = await refreshed(books);
      expect(summary?.players.find((p) => p.playerId === "a")).toMatchObject({
        boughtChips: 1200,
        cashedOutChips: 1700,
      });
      expect(await books.gameSummaries.list()).toEqual([summary]);
      expect(await chipsOf()).toEqual([
        ["a", 1200, 1700],
        ["b", 1000, 500],
      ]);
      expect((await books.playerViews.list()).map((v) => v.linesLeftOut)).toEqual([
        undefined,
        undefined,
      ]);
    });

    it.each([
      ["a second cash-out leaves the chips over", late("l1", "cash_out", "a", 1500)],
      ["a player is back at the table", late("l1", "buy_in", "a", 500)],
    ])("keeps the result last confirmed where %s", async (_, added) => {
      const [confirmed] = await refreshed(books);
      const copies = await books.playerViews.list();
      await books.ledger.append(added as LedgerEvent);
      const save = vi.spyOn(books.gameSummaries, "save");
      const replace = vi.spyOn(books.playerViews, "replace");

      expect(await refreshed(books)).toEqual([confirmed]);
      expect(await refreshed(books)).toEqual([confirmed]);
      expect(await books.playerViews.list()).toEqual(copies);
      expect(save).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    });

    it("follows the ledger again once such a game is opened, put right and settled", async () => {
      await refreshed(books);
      await books.ledger.append(late("l1", "cash_out", "a", 1500) as LedgerEvent);
      await refreshed(books);
      await books.games.save(reviseGame(game));
      expect(await refreshed(books)).toEqual([]);
      await books.ledger.append({
        ...meta("l2", game.createdAt + 7_400_000),
        type: "reversal",
        reversedEventId: "e3",
      });
      await books.games.save({ ...game, settledAt: (game.settledAt ?? 0) + 1 });
      const [summary] = await refreshed(books);
      expect(summary?.difference).toBe(0);
      expect(await chipsOf()).toEqual([
        ["a", 1000, 1500],
        ["b", 1000, 500],
      ]);
    });

    it("makes a summary from such books where none was kept", async () => {
      await books.ledger.append(late("l1", "buy_in", "a", 500) as LedgerEvent);
      const [summary] = await refreshed(books);
      expect(summary?.difference).not.toBe(0);
    });
  });

  it("drops the summary of a game whose results were opened again", async () => {
    await refreshed(books);
    await books.games.save(reviseGame(game));
    expect(await refreshed(books)).toEqual([]);
    expect(await books.gameSummaries.list()).toEqual([]);
    expect(await books.playerViews.list()).toEqual([]);
  });
  it("makes no summary or copies for a deleted settled game", async () => {
    await books.games.save(deleteGame(game, game.createdAt + 86_400_000));
    expect(await refreshed(books)).toEqual([]);
    expect(await books.gameSummaries.list()).toEqual([]);
    expect(await books.playerViews.list()).toEqual([]);
  });

  it("removes the summary and copies left by a settled game since deleted", async () => {
    await refreshed(books);
    expect(await books.gameSummaries.list()).toHaveLength(1);
    expect(await books.playerViews.list()).not.toEqual([]);
    await books.games.save(deleteGame(game, game.createdAt + 86_400_000));
    expect(await refreshed(books)).toEqual([]);
    expect(await books.gameSummaries.list()).toEqual([]);
    expect(await books.playerViews.list()).toEqual([]);
  });

  it("takes no notice of a deleted record left on a game that is settled again", async () => {
    // As an older app can leave it, writing its own status back over the deletion (ADR 0060)
    const deleted = deleteGame(game, game.createdAt + 86_400_000);
    await books.games.save({ ...deleted, status: "settled" });
    expect(await refreshed(books)).toHaveLength(1);
  });
});

describe("writeTransferMarks", () => {
  let db: ReturnType<typeof createGuestDatabase>;
  let books: Repository;
  // Both lose and pay the organizer, who keeps the table fees: 500 and 50, then 400 and 50
  const fromA = { from: "a", to: ORGANIZER_COLLECTOR, amount: cents(55000) };
  const fromB = { from: "b", to: ORGANIZER_COLLECTOR, amount: cents(45000) };
  const won = { from: ORGANIZER_COLLECTOR, to: "c", amount: cents(85000) };

  beforeEach(async () => {
    db = createGuestDatabase(`marks-${crypto.randomUUID()}`);
    books = createDexieRepository(db, "me");
    await books.games.save(game);
    await books.ledger.appendAll([
      event("e1", "buy_in", "a", 1000),
      event("e2", "buy_in", "b", 1000),
      event("e3", "buy_in", "c", 1000),
      event("e4", "cash_out", "a", 500),
      event("e5", "cash_out", "b", 600),
      event("e6", "cash_out", "c", 1900),
    ]);
    for (const id of ["a", "b", "c"]) await books.players.save(player(id, id));
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  const marks = async () => {
    const stored = await books.games.get("g");
    const named = (list: Game["doneTransfers"] = []) => list.map(({ from, to }) => `${from}>${to}`);
    return {
      done: named(stored?.doneTransfers),
      bad: named(stored?.badTransfers),
      allReceived: stored?.allReceived === true,
    };
  };

  it("adds each mark to those the stored game has, and is complete with the last", async () => {
    await writeTransferMarks(books, { gameId: "g", transfers: [fromA], to: "done" }, 10);
    await writeTransferMarks(books, { gameId: "g", transfers: [fromB], to: "done" }, 20);
    expect(await marks()).toEqual({
      done: ["a>organizer", "b>organizer"],
      bad: [],
      allReceived: false,
    });
    expect((await books.games.get("g"))?.doneTransfers?.map(({ doneAt }) => doneAt)).toEqual([
      10, 20,
    ]);

    await writeTransferMarks(books, { gameId: "g", transfers: [won], to: "done" }, 30);
    expect((await marks()).allReceived).toBe(true);
    const [summary] = await books.gameSummaries.list();
    expect(summary?.transfers.map(({ done }) => done)).toEqual([true, true, true]);
  });

  it("keeps a bad debt beside a transfer made, and takes one mark back on its own", async () => {
    await writeTransferMarks(books, { gameId: "g", transfers: [fromA], to: "done" }, 10);
    await writeTransferMarks(books, { gameId: "g", transfers: [fromB], to: "bad" }, 20);
    expect(await marks()).toMatchObject({ done: ["a>organizer"], bad: ["b>organizer"] });

    await writeTransferMarks(books, { gameId: "g", transfers: [fromA], to: "open" }, 30);
    expect(await marks()).toMatchObject({ done: [], bad: ["b>organizer"] });
  });

  it("marks the transfers last confirmed where the books no longer give a result", async () => {
    const confirmed = (await refreshed(books)).find(({ id }) => id === "g");
    const transfers = confirmed?.transfers.map(({ from, to, amount }) => ({ from, to, amount }));
    const copies = await books.playerViews.list();
    await books.ledger.append({
      ...event("late", "cash_out", "a", 1500),
      occurredAt: game.createdAt + 7_300_000,
    });
    if (!confirmed || !transfers) throw new Error("the game has transfers");
    await writeTransferMarks(books, { gameId: "g", transfers, to: "done" }, 9);

    expect((await books.games.get("g"))?.allReceived).toBe(true);
    const marked = {
      ...confirmed,
      transfers: transfers.map((transfer) => ({ ...transfer, done: true, doneAt: 9 })),
    };
    expect(await books.gameSummaries.list()).toEqual([marked]);
    expect(await refreshed(books)).toEqual([marked]);
    expect(await books.playerViews.list()).toEqual(copies);
  });

  it("writes nothing for a game missing, opened again or deleted since the page read it", async () => {
    const save = vi.spyOn(books.games, "save");
    await writeTransferMarks(books, { gameId: "none", transfers: [fromA], to: "done" }, 10);
    expect(save).not.toHaveBeenCalled();

    for (const changed of [reviseGame(game), deleteGame(game, 5)]) {
      await books.games.save(changed);
      save.mockClear();
      await writeTransferMarks(books, { gameId: "g", transfers: [fromA], to: "done" }, 10);
      expect(save).not.toHaveBeenCalled();
      expect(await books.games.get("g")).toEqual(changed);
    }
  });
});
