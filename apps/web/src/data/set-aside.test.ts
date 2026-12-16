import "fake-indexeddb/auto";

import {
  cents,
  type Game,
  type GameSummary,
  type InsuranceHand,
  type LedgerEvent,
  type Player,
  type PlayerGameView,
  RULE_30,
  type SavedInsuranceRule,
} from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAccountDatabase } from "./account-database";
import { createAccountRepository, isAccountRepository } from "./account-repository";
import { parseBackup, serializeBackup } from "./backup";
import { createDexieRepository, createGuestDatabase, type GameViews } from "./dexie-repository";
import { createFakeServer } from "./fake-remote";
import { bringGuestBooks, failureOf } from "./guest-import";
import {
  blockedGames,
  CopiesUnreadError,
  LockedGameError,
  lockedGames,
  NOTHING_SET_ASIDE,
  type SetAsideRecord,
  SetAsideRecordError,
  SetAsideRestoreError,
  setAsideOf,
  setAsideSettings,
  unreadableGames,
} from "./set-aside";
import { currentSummaries, viewsFollowed } from "./summaries";
import { createSync, memoryLock } from "./sync";

// The reconciler's default books are never used here: every call is given its own
vi.mock(".", () => ({ repository: {} }));

const SPACE = "space";
const opened: Dexie[] = [];

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** A device with the space's books, sending to a space in memory. */
function device() {
  const db = createAccountDatabase(SPACE, `test-set-aside-${crypto.randomUUID()}`);
  opened.push(db);
  const server = createFakeServer(SPACE);
  const onPulled = vi.fn();
  const sync = createSync({ db, remote: server, lock: memoryLock(), lockName: db.name, onPulled });
  const repository = createAccountRepository(db, SPACE, {
    changed: () => void sync.flush(),
    restore: (data) => sync.online(() => server.restore(data)),
  });
  sync.start();
  return { db, server, sync, repository, onPulled };
}

const game = (id: string, more: Partial<Game> = {}): Game => ({
  id,
  organizerId: SPACE,
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "open",
  createdAt: 1,
  ...more,
});

const player = (id: string, name: string): Player => ({
  id,
  organizerId: SPACE,
  name,
  initials: name.toLowerCase(),
  createdAt: 1,
});

const buyIn = (id: string, gameId: string, chips = 100): LedgerEvent => ({
  id,
  organizerId: SPACE,
  gameId,
  occurredAt: 1,
  type: "buy_in",
  playerId: "p",
  chips,
});

const hand = (id: string, gameId: string): InsuranceHand => ({
  id,
  organizerId: SPACE,
  gameId,
  status: "open",
  step: "players",
  players: [],
  pools: [0],
  board: [],
  purchases: [],
  declined: [],
  createdAt: 1,
});

const summary = (gameId: string): GameSummary => ({
  id: gameId,
  organizerId: SPACE,
  basis: "[]",
  startedAt: 1,
  day: "2026-11-28",
  settledAt: 2,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: 0,
  income: { rake: cents(0), insurance: cents(0), wage: cents(0), tableFee: cents(0) },
  difference: cents(0),
  absorbed: cents(0),
  players: [],
  transfers: [],
});

const view = (gameId: string, playerId: string): PlayerGameView => ({
  gameId,
  organizerId: SPACE,
  playerId,
  basis: "[]",
  startedAt: 1,
  day: "2026-11-28",
  settledAt: 2,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: 2,
  terms: {},
  difference: cents(0),
  result: {
    playerId,
    boughtChips: 100,
    cashedOutChips: 99,
    chipNet: cents(-100),
    share: cents(0),
    insurance: cents(0),
    wage: cents(0),
    tableFee: cents(0),
    total: cents(-100),
  },
  plan: "fewest",
  transfers: [
    { direction: "pay", amount: cents(100), with: "player", withName: "老王", done: false },
  ],
});

const RECORDS: SetAsideRecord[] = [
  { collection: "games", id: "unread" },
  { collection: "games", id: "held" },
  { collection: "ledgerEvents", id: "e9", gameId: "f1" },
  { collection: "insuranceHands", id: "h9", gameId: "f3" },
  { collection: "gameSummaries", id: "s1" },
  { collection: "playerViews", id: "v1", gameId: "v1" },
  { collection: "players", id: "p9" },
  { collection: "chargeRules", id: "c9" },
];

describe("what a set-aside record makes of its game", () => {
  it("leaves a game whose own document was set aside off every list", () => {
    expect(unreadableGames(RECORDS)).toEqual(new Set(["unread", "held"]));
  });

  it("locks a game with an event, a hand, a summary or a copy set aside, or held in an older copy", () => {
    expect(lockedGames(RECORDS, new Set(["held", "other"]))).toEqual(
      new Set(["held", "f1", "f3", "s1", "v1"]),
    );
  });

  it("takes no write in any game a record touches", () => {
    expect(blockedGames(RECORDS)).toEqual(new Set(["unread", "held", "f1", "f3", "s1", "v1"]));
  });

  it("counts saved settings for the notice, and locks nothing with them", () => {
    expect(setAsideSettings(RECORDS)).toBe(2);
    expect(lockedGames(RECORDS.slice(6), new Set())).toEqual(new Set());
  });

  it("knows a ledger event or hand whose row named no game locks nothing", () => {
    expect(lockedGames([{ collection: "ledgerEvents", id: "e" }], new Set())).toEqual(new Set());
  });
});

describe("the pull, with records set aside", () => {
  it("keeps the device's copy of a set-aside record, deletes nothing of it, and keeps the list", async () => {
    const { server, sync, repository, db } = device();
    server.put("games", game("held"));
    server.put("games", game("f1"));
    server.put("ledgerEvents", buyIn("e1", "f1"));
    server.put("gameSummaries", summary("held"));
    await sync.pull();
    expect(await db.games.get("held")).toBeDefined();

    // A newer version rewrites "held" and adds an event to "f1": neither can be read here
    server.setAside = [
      { collection: "games", id: "held" },
      { collection: "ledgerEvents", id: "e2", gameId: "f1" },
      { collection: "gameSummaries", id: "held", gameId: "held" },
    ];
    // What the account returns lacks them, as a read that sets them aside does
    const snapshot = server.snapshot();
    server.pull = async () => ({
      books: { ...snapshot.books, games: snapshot.books.games.filter(({ id }) => id !== "held") },
      summaries: [],
      playerViews: snapshot.playerViews,
      setAside: server.setAside ?? [],
    });

    expect(await sync.pull()).toBeGreaterThan(0);
    expect(await db.games.get("held")).toEqual(game("held"));
    expect(await db.gameSummaries.get("held")).toEqual(summary("held"));
    expect(await db.ledgerEvents.get("e1")).toEqual(buyIn("e1", "f1"));
    const state = await repository.setAside.read();
    expect(state.records).toHaveLength(3);
    expect(state.unreadable).toEqual(new Set(["held"]));
    expect(state.locked).toEqual(new Set(["held", "f1"]));
  });

  it("replaces the list at each pull, and clears it when a pull finds none", async () => {
    const { server, sync, repository, onPulled } = device();
    server.put("games", game("f1"));
    server.setAside = [{ collection: "ledgerEvents", id: "e2", gameId: "f1" }];
    await sync.pull();
    expect((await repository.setAside.read()).locked).toEqual(new Set(["f1"]));

    server.setAside = [{ collection: "games", id: "f2" }];
    onPulled.mockClear();
    await sync.pull();
    const second = await repository.setAside.read();
    expect(second.records).toEqual([{ collection: "games", id: "f2" }]);
    expect(second.locked).toEqual(new Set());
    // The pages read again what the change in the list makes of them
    expect(onPulled).toHaveBeenCalled();

    server.setAside = [];
    await sync.pull();
    expect(await repository.setAside.read()).toBe(NOTHING_SET_ASIDE);
  });

  it("lets a step that has to reach the account run when only records are set aside", async () => {
    const { server, sync } = device();
    server.setAside = [{ collection: "games", id: "f2" }];
    await expect(sync.online(async () => "ran")).resolves.toBe("ran");
  });
});

describe("the guards of an account's books", () => {
  /** A device whose last pull set aside one event of `f1`, holding `f1` and `g7` */
  async function locked() {
    const books = device();
    const { server, sync } = books;
    server.put("games", game("f1"));
    server.put("games", game("g7"));
    server.put("players", player("p", "阿杰"));
    server.put("insuranceHands", hand("h1", "f1"));
    server.setAside = [{ collection: "ledgerEvents", id: "e9", gameId: "f1" }];
    await sync.pull();
    return books;
  }

  it("refuses each write to a locked game, writing nothing and sending nothing", async () => {
    const { repository, db } = await locked();
    const refused = [
      () => repository.ledger.append(buyIn("x1", "f1")),
      () => repository.ledger.appendAll([buyIn("x2", "g7"), buyIn("x3", "f1")]),
      () => repository.games.save(game("f1", { status: "settling" })),
      () => repository.insuranceHands.save(hand("h2", "f1")),
      () => repository.insuranceHands.remove("h1"),
      () => repository.gameSummaries.save(summary("f1")),
      () => repository.gameSummaries.remove("f1"),
      () => repository.playerViews.replace("f1", [view("f1", "p")]),
      () => repository.playerViews.remove("f1"),
    ];
    for (const write of refused) {
      const error = await write().then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(LockedGameError);
      expect((error as LockedGameError).gameId).toBe("f1");
    }
    expect(await db.outbox.count()).toBe(0);
    expect(await db.ledgerEvents.count()).toBe(0);
    expect((await db.games.get("f1"))?.status).toBe("open");
    expect(await db.insuranceHands.get("h1")).toBeDefined();
  });

  it("refuses removing a hand the device lacks where the row set aside names a locked game", async () => {
    const { server, sync, repository } = device();
    server.put("games", game("f1"));
    server.setAside = [{ collection: "insuranceHands", id: "h9", gameId: "f1" }];
    await sync.pull();
    await expect(repository.insuranceHands.remove("h9")).rejects.toBeInstanceOf(LockedGameError);
  });

  it("lets every other game record and settle as before", async () => {
    const { repository, sync, server } = await locked();
    await repository.ledger.append(buyIn("x1", "g7"));
    await repository.games.save(game("g7", { status: "settled" }));
    await repository.gameSummaries.save(summary("g7"));
    await repository.games.save(game("new"));
    expect(await sync.flush()).toBe("sent");
    const { books } = server.snapshot();
    expect(books.ledgerEvents.map(({ id }) => id)).toEqual(["x1"]);
    expect(books.games.find(({ id }) => id === "g7")?.status).toBe("settled");
  });

  it("leaves a game it cannot read off its lists, older copy and all", async () => {
    const { server, sync, repository } = device();
    server.put("games", game("held"));
    await sync.pull();
    server.setAside = [{ collection: "games", id: "held" }];
    const before = server.snapshot();
    server.pull = async () => ({
      books: { ...before.books, games: [] },
      summaries: [],
      playerViews: [],
      setAside: server.setAside ?? [],
    });
    await sync.pull();
    expect(await repository.games.list()).toEqual([]);
    expect(await repository.games.get("held")).toBeUndefined();
    await expect(repository.games.save(game("held"))).rejects.toBeInstanceOf(LockedGameError);
  });

  it("refuses a restore while anything is set aside, and adds nothing", async () => {
    const { server, sync, repository } = device();
    server.setAside = [{ collection: "chargeRules", id: "c9" }];
    await sync.pull();
    const data = await repository.backup.exportAll();
    await expect(
      repository.backup.restore({ ...data, games: [game("from-backup")] }),
    ).rejects.toBeInstanceOf(SetAsideRestoreError);
    expect(server.snapshot().books.games).toEqual([]);
  });

  it("exports what it can read as a backup that restores, whatever is set aside", async () => {
    const { server, sync, repository } = device();
    const event = { organizerId: SPACE, occurredAt: 2 } as const;
    const kept = [buyIn("e1", "read"), buyIn("e2", "part")];
    const loose: LedgerEvent[] = [
      // Its game is set aside, and this device never held it
      buyIn("e3", "unread"),
      // What it takes back is set aside
      { ...event, id: "e4", gameId: "part", type: "reversal", reversedEventId: "e9" },
    ];
    const snapshot = server.snapshot();
    server.pull = async () => ({
      ...snapshot,
      books: {
        ...snapshot.books,
        games: [game("part"), game("read")],
        players: [player("p", "Amy")],
        ledgerEvents: [...kept, ...loose],
        insuranceHands: [hand("h1", "unread")],
      },
      setAside: [
        { collection: "games", id: "unread" },
        { collection: "ledgerEvents", id: "e9", gameId: "part" },
      ],
    });
    await sync.pull();

    const parsed = parseBackup(serializeBackup(await repository.backup.exportAll(), 1));
    if (!parsed.ok) throw new Error(parsed.issue);
    const updated = device();
    expect(await updated.repository.backup.restore(parsed.data)).toEqual({ added: 5, skipped: 0 });
    const books = await updated.repository.backup.exportAll();
    expect(books.games.map(({ id }) => id).sort()).toEqual(["part", "read"]);
    expect(books.ledgerEvents).toEqual(kept);
    expect(books.insuranceHands).toEqual([]);
  });

  it("refuses a restore when the read made just before it finds records set aside", async () => {
    const { db, server, repository, sync } = device();
    const restore = vi.fn(server.restore);
    // As the app's own hook does: asked again once the account has been read
    const books = createAccountRepository(db, SPACE, {
      changed: () => void sync.flush(),
      restore: (data) =>
        sync.online(async () => {
          if ((await books.setAside.read()).any) throw new SetAsideRestoreError();
          return restore(data);
        }),
    });
    server.setAside = [{ collection: "games", id: "f2" }];
    const data = await repository.backup.exportAll();
    await expect(books.backup.restore(data)).rejects.toBeInstanceOf(SetAsideRestoreError);
    expect(restore).not.toHaveBeenCalled();
  });
});

describe("saved settings and players set aside", () => {
  const rule = (id: string, name: string): SavedInsuranceRule => ({
    id,
    organizerId: SPACE,
    name,
    createdAt: 1,
    rule: RULE_30,
  });

  /** A device holding older copies of a player and a rule the account now holds in a newer form */
  async function held() {
    const books = device();
    const { server, sync } = books;
    server.put("players", player("p", "阿杰"));
    server.put("players", player("q", "小白"));
    server.put("insuranceRules", rule("r1", "常用"));
    server.put("insuranceRules", rule("r2", "另一个"));
    await sync.pull();
    const before = server.snapshot();
    server.setAside = [
      { collection: "players", id: "p" },
      { collection: "insuranceRules", id: "r1" },
    ];
    server.pull = async () => ({
      books: {
        ...before.books,
        players: before.books.players.filter(({ id }) => id !== "p"),
        insuranceRules: before.books.insuranceRules.filter(({ id }) => id !== "r1"),
      },
      summaries: [],
      playerViews: [],
      setAside: server.setAside ?? [],
    });
    await sync.pull();
    return books;
  }

  it("keeps showing an older copy of a player set aside, and refuses to save it", async () => {
    const { repository, db } = await held();
    expect((await repository.players.list()).map(({ id }) => id).sort()).toEqual(["p", "q"]);
    const error = await repository.players.save(player("p", "阿杰改")).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(SetAsideRecordError);
    expect((error as SetAsideRecordError).collection).toBe("players");
    expect((await db.players.get("p"))?.name).toBe("阿杰");
    expect(await db.outbox.count()).toBe(0);
    // Another player saves as before, and no game is locked by it
    await repository.players.save(player("q", "小白改"));
    expect((await repository.setAside.read()).blocked).toEqual(new Set());
  });

  it("leaves an older copy of a rule set aside off its list, and refuses to save or remove it", async () => {
    const { repository, db } = await held();
    expect((await repository.insuranceRules.list()).map(({ id }) => id)).toEqual(["r2"]);
    await expect(repository.insuranceRules.save(rule("r1", "改名"))).rejects.toBeInstanceOf(
      SetAsideRecordError,
    );
    await expect(repository.insuranceRules.remove("r1")).rejects.toBeInstanceOf(
      SetAsideRecordError,
    );
    expect(await db.insuranceRules.get("r1")).toEqual(rule("r1", "常用"));
    expect(await db.outbox.count()).toBe(0);
    await repository.insuranceRules.save(rule("r2", "改名"));
    expect(await db.outbox.count()).toBe(1);
  });
});

describe("the reports' reconciler, with a locked game", () => {
  it("neither makes, removes nor rewrites a locked game's summary or copies, and shows the one kept", async () => {
    const { server, sync, repository, db } = device();
    // A settled game whose summary is out of date, and a game no longer settled with one left
    server.put("games", game("f1", { status: "settled" }));
    server.put("games", game("f4", { status: "open" }));
    server.put("players", player("p", "阿杰"));
    server.put("gameSummaries", summary("f1"));
    server.put("gameSummaries", summary("f4"));
    const copies: GameViews = { id: "f4", organizerId: SPACE, views: [view("f4", "p")] };
    server.put("playerViews", copies);
    server.setAside = [
      { collection: "ledgerEvents", id: "e9", gameId: "f1" },
      { collection: "ledgerEvents", id: "e8", gameId: "f4" },
    ];
    await sync.pull();
    const save = vi.spyOn(repository.gameSummaries, "save");
    const remove = vi.spyOn(repository.gameSummaries, "remove");
    const replace = vi.spyOn(repository.playerViews, "replace");
    const removeViews = vi.spyOn(repository.playerViews, "remove");

    const shown = await currentSummaries(repository);
    await viewsFollowed(repository);

    expect(shown.map(({ id }) => id).sort()).toEqual(["f1", "f4"]);
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(removeViews).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(0);
  });
});

describe("a guest's books", () => {
  it("never have anything set aside, and the reconciler reads them as before", async () => {
    const db = createGuestDatabase(`test-guest-${crypto.randomUUID()}`);
    opened.push(db);
    const guest = createDexieRepository(db, "guest");
    expect(isAccountRepository(guest)).toBe(false);
    expect(await setAsideOf(guest)).toBe(NOTHING_SET_ASIDE);
    await guest.games.save({ ...game("g"), organizerId: "guest", status: "settled" });
    const shown = await currentSummaries(guest);
    expect(shown.map(({ id }) => id)).toEqual(["g"]);
  });
});

describe("rework 1", () => {
  it("makes and sends no own record that the account holds in a form it cannot read", async () => {
    const { server, sync, repository, db } = device();
    server.setAside = [{ collection: "players", id: "__organizer__" }];
    await sync.pull();
    const own = player("__organizer__", "老王");
    await expect(repository.players.ensure(own)).rejects.toBeInstanceOf(SetAsideRecordError);
    expect(await db.outbox.count()).toBe(0);
    // The list has no own record, as the account's cannot be read here
    expect(await repository.players.list()).toEqual([]);
  });

  it("returns the device's own record where it has one, and sends nothing", async () => {
    const { server, sync, repository, db } = device();
    server.put("players", player("__organizer__", "老王"));
    await sync.pull();
    server.setAside = [{ collection: "players", id: "__organizer__" }];
    const before = server.snapshot();
    server.pull = async () => ({
      books: { ...before.books, players: [] },
      summaries: [],
      playerViews: [],
      setAside: server.setAside ?? [],
    });
    await sync.pull();
    const kept = await repository.players.ensure(player("__organizer__", "别的名字"));
    expect(kept.name).toBe("老王");
    expect(await db.outbox.count()).toBe(0);
  });

  it("brings no guest records in while anything is set aside, and says to update", async () => {
    const { server, sync, repository } = device();
    server.setAside = [{ collection: "games", id: "f2" }];
    await sync.pull();
    const guestDb = createGuestDatabase(`test-guest-${crypto.randomUUID()}`);
    opened.push(guestDb);
    const guest = createDexieRepository(guestDb, "guest");
    await guest.games.save({ ...game("guest-game"), organizerId: "guest" });
    const marks = new Map<string, string>();
    const error = await bringGuestBooks({
      guest,
      destination: { repository, organizerId: SPACE, ownerName: "老王" },
      marks: { get: (space) => marks.get(space), set: (space, mark) => marks.set(space, mark) },
      letGo: () => undefined,
    }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(SetAsideRestoreError);
    expect(failureOf(error)).toBe("update");
    expect(server.snapshot().books.games).toEqual([]);
  });

  it("keeps a game locked by a players' copy when the copies cannot be read", async () => {
    const { server, sync, repository } = device();
    server.put("games", game("f5", { status: "settled" }));
    server.setAside = [
      { collection: "playerViews", id: "f5", gameId: "f5" },
      { collection: "games", id: "f2" },
    ];
    await sync.pull();
    expect((await repository.setAside.read()).locked).toEqual(new Set(["f5"]));

    // The copies cannot be read this time; the games set aside are gone
    server.viewsUnreadable = true;
    server.setAside = [];
    await sync.pull();
    const state = await repository.setAside.read();
    expect(state.records).toEqual([{ collection: "playerViews", id: "f5", gameId: "f5" }]);
    expect(state.locked).toEqual(new Set(["f5"]));
    await expect(repository.playerViews.replace("f5", [view("f5", "p")])).rejects.toBeInstanceOf(
      LockedGameError,
    );

    // Read again, with nothing set aside, the copies unlock it
    server.viewsUnreadable = false;
    await sync.pull();
    expect(await repository.setAside.read()).toBe(NOTHING_SET_ASIDE);
  });
});

describe("rework 2: copies that could not be read at all", () => {
  it("writes no copy for any game until a pull reads them, and locks nothing", async () => {
    const { server, sync, repository, db } = device();
    server.put("games", game("g9", { status: "settled" }));
    server.put("players", player("p", "阿杰"));
    server.put("gameSummaries", summary("g9"));
    server.viewsUnreadable = true;
    await sync.pull();

    const state = await repository.setAside.read();
    expect(state.copiesUnread).toBe(true);
    expect(state.any).toBe(false);
    expect(state.locked).toEqual(new Set());
    await expect(repository.playerViews.replace("g9", [view("g9", "p")])).rejects.toBeInstanceOf(
      CopiesUnreadError,
    );
    await expect(repository.playerViews.remove("g9")).rejects.toBeInstanceOf(CopiesUnreadError);
    // The game itself still records and settles
    await repository.ledger.append(buyIn("x9", "g9"));

    // The reconciler writes no copy, quietly
    const replace = vi.spyOn(repository.playerViews, "replace");
    await currentSummaries(repository);
    await viewsFollowed(repository);
    expect(replace).not.toHaveBeenCalled();
    // Nothing of the copies waits to be sent, whatever of the buy-in has gone already
    const waiting = await db.outbox.toArray();
    expect(
      waiting.flatMap(({ keys }) => keys).filter((key) => key.startsWith("playerViews:")),
    ).toEqual([]);

    // Read again, the copies are written as before
    server.viewsUnreadable = false;
    await sync.flush();
    await sync.pull();
    expect((await repository.setAside.read()).copiesUnread).toBe(false);
    await repository.playerViews.replace("g9", [view("g9", "p")]);
  });
});
