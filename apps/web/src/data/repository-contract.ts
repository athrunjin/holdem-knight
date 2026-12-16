/**
 * What every repository has to do, whatever it keeps its records in. The device's own storage and
 * an account's are both held to it, so the app reads and writes either the same way (ADR 0005).
 */
import {
  type BackupData,
  backupForOrganizer,
  cents,
  ForeignOrganizerError,
  type Game,
  type GameSummary,
  type InsuranceHand,
  type LedgerEvent,
  type Player,
  type PlayerGameView,
  type Repository,
  RULE_30,
  type SavedChargeRule,
  type SavedGameConfig,
  type SavedInsuranceRule,
  type SavedOddsTable,
} from "@holdem-knight/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** A repository of one organizer, with nothing kept yet. */
export interface Books {
  readonly repository: Repository;
  readonly organizerId: string;
}

export interface Storage {
  /** Two organizers who share the same storage */
  readonly me: Books;
  readonly other: Books;
  /** An organizer with nothing kept, for a backup to be restored to */
  readonly elsewhere: Books;
  /** Clears away what the tests made */
  readonly dispose: () => Promise<void>;
}

const game = (id: string, organizerId: string, createdAt: number): Game => ({
  id,
  organizerId,
  currency: "AUD",
  smallBlindChips: 100,
  bigBlindChips: 200,
  chipRatio: { chips: 100, amount: cents(100) },
  status: "open",
  createdAt,
});

const player = (id: string, organizerId: string, name: string): Player => ({
  id,
  organizerId,
  name,
  initials: name.toLowerCase(),
  createdAt: 1,
});

const buyIn = (
  id: string,
  organizerId: string,
  gameId: string,
  occurredAt: number,
): LedgerEvent => ({
  id,
  organizerId,
  gameId,
  occurredAt,
  type: "buy_in",
  playerId: "p1",
  chips: 1000,
});

const hand = (
  id: string,
  organizerId: string,
  gameId: string,
  createdAt: number,
): InsuranceHand => ({
  id,
  organizerId,
  gameId,
  status: "open",
  step: "players",
  players: [],
  pools: [0],
  board: [],
  purchases: [],
  declined: [],
  createdAt,
});

const named = (id: string, organizerId: string, name: string, createdAt: number) => ({
  id,
  organizerId,
  name,
  createdAt,
});

const insuranceRule = (...of: Parameters<typeof named>): SavedInsuranceRule => ({
  ...named(...of),
  rule: RULE_30,
});
const oddsTable = (...of: Parameters<typeof named>): SavedOddsTable => ({
  ...named(...of),
  oddsHundredths: [3000, 1500],
});
const wageRule = (...of: Parameters<typeof named>): SavedChargeRule => ({
  ...named(...of),
  kind: "wage",
  rule: { hourly: cents(2500), unitMinutes: 1, rounding: "nearest" },
});
const gameConfig = (...of: Parameters<typeof named>): SavedGameConfig => ({
  ...named(...of),
  settings: {
    currency: "CNY",
    smallBlindChips: 5,
    bigBlindChips: 10,
    chipRatio: { chips: 1, amount: cents(100) },
    buyInBigBlinds: 100,
  },
});

const summary = (gameId: string, organizerId: string, rake: number): GameSummary => ({
  id: gameId,
  organizerId,
  basis: "[1,5,null,[]]",
  startedAt: 1,
  day: "2026-11-21",
  settledAt: 5,
  currency: "AUD",
  chipRatio: { chips: 100, amount: cents(100) },
  smallBlindChips: 100,
  bigBlindChips: 200,
  playerCount: 1,
  income: { rake: cents(rake), insurance: cents(-300), wage: cents(0), tableFee: cents(0) },
  difference: cents(0),
  absorbed: cents(0),
  players: [
    {
      playerId: "p1",
      boughtChips: 1000,
      cashedOutChips: 400,
      chipNet: cents(-600),
      share: cents(0),
      insurance: cents(0),
      wage: cents(0),
      tableFee: cents(0),
      total: cents(-600),
    },
  ],
  transfers: [{ from: "p1", to: "organizer", amount: cents(600), done: false }],
});

/** A player's copy of a game, with everything a copy can hold. */
const view = (
  gameId: string,
  organizerId: string,
  playerId: string,
  total = -600,
): PlayerGameView => ({
  gameId,
  organizerId,
  playerId,
  basis: "[1,5,null,[]]",
  name: "张三",
  startedAt: 1,
  day: "2026-11-21",
  settledAt: 5,
  playedMs: 4,
  timeZone: "Asia/Shanghai",
  currency: "AUD",
  chipRatio: { chips: 100, amount: cents(100) },
  smallBlindChips: 100,
  bigBlindChips: 200,
  buyInBigBlinds: 100,
  handChips: 20000,
  playerCount: 3,
  terms: {
    insurance: { ...RULE_30, turnCoverLimit: "stake" },
    tableFee: { amount: cents(5000), minMinutes: 30 },
    wage: { hourly: cents(2500), unitMinutes: 15, rounding: "up" },
    rake: { percent: 5, rounding: "nearest", roundTo: { unit: "smallBlinds", amount: 1 } },
    rakeInSplit: true,
  },
  difference: cents(100),
  imbalanceHandling: "split",
  tableBoughtChips: 60000,
  differenceChips: 100,
  result: {
    playerId,
    boughtChips: 1000,
    cashedOutChips: 400,
    chipNet: cents(-600),
    share: cents(-1),
    insurance: cents(0),
    wage: cents(0),
    tableFee: cents(5000),
    total: cents(total),
  },
  waived: [{ kind: "wage", part: "base" }],
  plan: "player",
  collecting: true,
  transfers: [
    {
      direction: "pay",
      amount: cents(600),
      with: "player",
      withName: "李四",
      done: true,
      doneAt: 9,
    },
    {
      direction: "receive",
      amount: cents(300),
      with: "organizer",
      done: false,
      bad: true,
      badAt: 8,
    },
    { direction: "receive", amount: cents(1), with: "insurance", done: false },
  ],
  record: [
    { id: "e1", kind: "buy_in", chips: 20000, occurredAt: 1 },
    { id: "e2", kind: "rebuy", chips: 40000, occurredAt: 2 },
    { id: "e3", kind: "reduce", chips: 20000, occurredAt: 3 },
    { id: "e4", kind: "insurance_buy", chips: 500, occurredAt: 3 },
    { id: "e5", kind: "cash_out", chips: 0, occurredAt: 4 },
    { id: "e6", kind: "return", chips: 0, occurredAt: 4 },
    { id: "e7", kind: "cash_out", chips: 400, occurredAt: 5 },
  ],
  chargeStatus: {
    seatedMs: 4,
    tableFee: cents(5000),
    wageParts: [
      { part: "base", hourly: cents(2500), minutes: 60, amount: cents(2500) },
      { part: "time-1", hourly: cents(3000), minutes: 30, amount: cents(1500) },
    ],
    tableFeeShortMs: 0,
  },
  charges: [
    { kind: "table_fee", amount: cents(5000), waived: false },
    {
      kind: "wage",
      part: "base",
      hourly: cents(2500),
      minutes: 60,
      amount: cents(2500),
      waived: true,
    },
    {
      kind: "wage",
      part: "time-1",
      hourly: cents(3000),
      minutes: 30,
      amount: cents(1500),
      waived: true,
    },
  ],
  insurance: { beforeSplit: cents(2), share: cents(-2) },
});

/**
 * A copy written before copies held the player's record, charges and insurance, and the table's
 * Buy-in and chip difference.
 */
const oldView = (gameId: string, organizerId: string, playerId: string): PlayerGameView => {
  const {
    record: _,
    chargeStatus: __,
    charges: ___,
    insurance: ____,
    tableBoughtChips: _____,
    differenceChips: ______,
    ...old
  } = view(gameId, organizerId, playerId);
  return old;
};

const byGameAndPlayer = (views: readonly PlayerGameView[]) =>
  views.toSorted((a, b) =>
    a.gameId === b.gameId ? a.playerId.localeCompare(b.playerId) : a.gameId.localeCompare(b.gameId),
  );

const EMPTY: BackupData = {
  games: [],
  players: [],
  ledgerEvents: [],
  insuranceRules: [],
  insuranceHands: [],
  gameConfigs: [],
  oddsTables: [],
  chargeRules: [],
};

/** Runs the contract against a storage, made anew for each test. */
export function describeRepository(name: string, open: () => Promise<Storage>) {
  describe(`${name}: what every repository does`, () => {
    let storage: Storage;
    let repository: Repository;
    let me: string;
    let other: Repository;
    let them: string;

    beforeEach(async () => {
      storage = await open();
      ({ repository, organizerId: me } = storage.me);
      ({ repository: other, organizerId: them } = storage.other);
    });

    afterEach(async () => {
      await storage.dispose();
    });

    it("lists games newest first and updates on saving the same ID", async () => {
      await repository.games.save(game("old", me, 1));
      await repository.games.save(game("new", me, 2));
      await repository.games.save({ ...game("old", me, 1), status: "settled" });

      const games = await repository.games.list();
      expect(games.map((g) => g.id)).toEqual(["new", "old"]);
      expect(await repository.games.get("old")).toEqual({
        ...game("old", me, 1),
        status: "settled",
      });
      expect(await repository.games.get("none")).toBeUndefined();
    });

    it("keeps a deleted game: it saves, lists and gets back with its status and when", async () => {
      const deleted = {
        ...game("gone", me, 2),
        status: "deleted",
        settledAt: 2,
        deleted: { at: 3, from: "settled" },
      } as const;
      await repository.games.save(game("kept", me, 1));
      await repository.games.save(game("gone", me, 2));
      await repository.ledger.append(buyIn("e", me, "gone", 2));
      await repository.games.save(deleted);

      expect((await repository.games.list()).map((g) => g.id)).toEqual(["gone", "kept"]);
      expect(await repository.games.get("gone")).toEqual(deleted);
      // Its ledger stays as it was
      expect((await repository.ledger.listByGame("gone")).map((e) => e.id)).toEqual(["e"]);
    });

    it("carries a deleted game through a backup, still deleted", async () => {
      const deleted = {
        ...game("gone", me, 1),
        status: "deleted",
        deleted: { at: 3, from: "open" },
      } as const;
      await repository.games.save(deleted);
      const backup = await repository.backup.exportAll();
      expect(backup.games).toEqual([deleted]);

      const { repository: target, organizerId } = storage.elsewhere;
      await target.backup.restore(backupForOrganizer(backup, organizerId));
      expect(await target.games.get("gone")).toEqual({ ...deleted, organizerId });
    });

    it("sorts players by name and updates on saving the same ID", async () => {
      await repository.players.save(player("b", me, "Bob"));
      await repository.players.save(player("a", me, "Alice"));
      await repository.players.save(player("c", me, "张三"));
      await repository.players.save(player("b", me, "Bobby"));

      expect((await repository.players.list()).map((p) => p.name)).toEqual([
        "Alice",
        "Bobby",
        "张三",
      ]);
      expect(await repository.players.get("a")).toEqual(player("a", me, "Alice"));
    });

    it("keeps the record first ensured under an ID, once, and returns it", async () => {
      const own = player("organizer", me, "我");
      expect(await repository.players.ensure(own)).toEqual(own);
      // Again, under another name: the record kept stays as it is
      expect(await repository.players.ensure({ ...own, name: "Me" })).toEqual(own);
      // A rename is kept too, and ensuring again does not undo it
      await repository.players.save({ ...own, name: "老板" });
      expect(await repository.players.ensure(own)).toEqual({ ...own, name: "老板" });
      expect((await repository.players.list()).filter((p) => p.id === "organizer")).toHaveLength(1);
    });

    it("keeps one record when it is ensured twice at once", async () => {
      const own = player("organizer", me, "我");
      const [first, second] = await Promise.all([
        repository.players.ensure(own),
        repository.players.ensure({ ...own, name: "Me" }),
      ]);
      expect(first).toEqual(second);
      expect(await repository.players.list()).toEqual([first]);
    });

    it("refuses to ensure another organizer's record", async () => {
      await expect(repository.players.ensure(player("organizer", them, "Eve"))).rejects.toThrow(
        ForeignOrganizerError,
      );
    });

    it("sorts ledger events by time, then by ID, and returns only this game's", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.games.save(game("g2", me, 2));
      await repository.ledger.append(buyIn("later", me, "g1", 2));
      await repository.ledger.append(buyIn("z-same-time", me, "g1", 1));
      await repository.ledger.append(buyIn("a-same-time", me, "g1", 1));
      await repository.ledger.append(buyIn("elsewhere", me, "g2", 1));

      const events = await repository.ledger.listByGame("g1");
      expect(events.map((e) => e.id)).toEqual(["a-same-time", "z-same-time", "later"]);
      expect(events[2]).toEqual(buyIn("later", me, "g1", 2));
    });

    it("lists the IDs of a game's ledger events, and only this game's", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.games.save(game("g2", me, 2));
      expect(await repository.ledger.listIds("g1")).toEqual([]);
      await repository.ledger.appendAll([buyIn("e2", me, "g1", 2), buyIn("e1", me, "g1", 1)]);
      await repository.ledger.append(buyIn("elsewhere", me, "g2", 1));

      expect((await repository.ledger.listIds("g1")).toSorted()).toEqual(["e1", "e2"]);
    });

    it("does not let the same ID overwrite a ledger event", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.ledger.append(buyIn("e1", me, "g1", 1));

      await expect(repository.ledger.append(buyIn("e1", me, "g1", 2))).rejects.toThrow();
      const events = await repository.ledger.listByGame("g1");
      expect(events.map((e) => e.occurredAt)).toEqual([1]);
    });

    it("writes nothing if one event in a batch fails", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.ledger.append(buyIn("e1", me, "g1", 1));

      await expect(
        repository.ledger.appendAll([buyIn("e2", me, "g1", 2), buyIn("e1", me, "g1", 3)]),
      ).rejects.toThrow();
      const events = await repository.ledger.listByGame("g1");
      expect(events.map((e) => e.id)).toEqual(["e1"]);
    });

    it("keeps a player's pause and resume, and the reversal of a pause, as they were written", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.ledger.append(buyIn("e1", me, "g1", 1));
      const at = { organizerId: me, gameId: "g1" };
      const written: LedgerEvent[] = [
        { ...at, id: "e2", occurredAt: 2, type: "seat_pause", playerId: "p1" },
        { ...at, id: "e3", occurredAt: 3, type: "seat_resume", playerId: "p1" },
      ];
      await repository.ledger.appendAll(written);
      const undo: LedgerEvent = {
        ...at,
        id: "e4",
        occurredAt: 4,
        type: "reversal",
        reversedEventId: "e2",
      };
      await repository.ledger.append(undo);

      const events = await repository.ledger.listByGame("g1");
      expect(events).toEqual([buyIn("e1", me, "g1", 1), ...written, undo]);
    });

    it("lists every event of a long game", async () => {
      await repository.games.save(game("g1", me, 1));
      const many = Array.from({ length: 1100 }, (_, i) =>
        buyIn(`e${String(i).padStart(4, "0")}`, me, "g1", i),
      );
      await repository.ledger.appendAll(many);

      const events = await repository.ledger.listByGame("g1");
      expect(events).toHaveLength(1100);
      expect(events.at(-1)?.id).toBe("e1099");
    });

    it("keeps each list of saved things oldest first, saved by ID, and deleted", async () => {
      const lists = [
        [repository.insuranceRules, insuranceRule],
        [repository.oddsTables, oddsTable],
        [repository.chargeRules, wageRule],
        [repository.gameConfigs, gameConfig],
      ] as const;
      for (const [list, make] of lists) {
        const save = list.save as (record: unknown) => Promise<void>;
        await save(make("newer", me, "新的", 2));
        await save(make("older", me, "旧的", 1));
        await save(make("newer", me, "改名", 2));

        const kept = (await list.list()) as readonly { id: string; name: string }[];
        expect(kept.map(({ id, name }) => [id, name])).toEqual([
          ["older", "旧的"],
          ["newer", "改名"],
        ]);
        await list.remove("older");
        expect((await list.list()).map(({ id }) => id)).toEqual(["newer"]);
      }
    });

    it("keeps the same ID apart in two lists of saved things", async () => {
      await repository.insuranceRules.save(insuranceRule("same", me, "保险", 1));
      await repository.oddsTables.save(oddsTable("same", me, "赔率", 1));
      await repository.insuranceRules.remove("same");

      expect(await repository.insuranceRules.list()).toEqual([]);
      expect(await repository.oddsTables.list()).toEqual([oddsTable("same", me, "赔率", 1)]);
    });

    it("lists a game's insurance hands oldest first, saves by ID and deletes", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.games.save(game("g2", me, 2));
      await repository.insuranceHands.save(hand("second", me, "g1", 2));
      await repository.insuranceHands.save(hand("first", me, "g1", 1));
      await repository.insuranceHands.save(hand("elsewhere", me, "g2", 1));
      await repository.insuranceHands.save({ ...hand("first", me, "g1", 1), status: "done" });

      const hands = await repository.insuranceHands.listByGame("g1");
      expect(hands.map(({ id, status }) => [id, status])).toEqual([
        ["first", "done"],
        ["second", "open"],
      ]);
      await repository.insuranceHands.remove("first");
      expect((await repository.insuranceHands.listByGame("g1")).map(({ id }) => id)).toEqual([
        "second",
      ]);
    });

    it("keeps a hand worked from counts of outs and a hand begun with the board dealt whole", async () => {
      await repository.games.save(game("g1", me, 1));
      const quick: InsuranceHand = {
        ...hand("quick", me, "g1", 1),
        status: "done",
        step: "summary",
        players: [
          { playerId: "p1", chips: 1000, cover: false, cards: [] },
          { playerId: "p2", chips: 1000, cover: true, cards: [] },
        ],
        quick: { leaders: { turn: "p1", river: "p2" }, winnerIds: ["p2"] },
        purchases: [
          {
            id: "b1",
            offerKey: "quick:overtake",
            playerId: "p1",
            street: "turn",
            outs: [],
            outsCount: 8,
            oddsHundredths: 400,
            premiumChips: 100,
            payoutChips: 400,
            hit: true,
          },
          {
            id: "b2",
            offerKey: "quick:tie",
            playerId: "p2",
            street: "river",
            outs: [],
            outsCount: 3,
            tie: true,
            oddsHundredths: 1100,
            premiumChips: 50,
            payoutChips: 550,
            hit: false,
          },
        ],
      };
      const entered: InsuranceHand = {
        ...hand("entered", me, "g1", 2),
        step: "deal",
        players: [
          { playerId: "p1", chips: 1000, cover: false, cards: [0, 1] },
          { playerId: "p2", chips: 1000, cover: true, cards: [2, 3] },
        ],
        board: [10, 20, 30, 40],
        enteredBoardCards: 4,
        declined: ["river:p1"],
      };
      await repository.insuranceHands.save(quick);
      await repository.insuranceHands.save(entered);

      expect(await repository.insuranceHands.listByGame("g1")).toEqual([quick, entered]);
    });

    it("keeps one summary for a game, replaced on saving and deleted", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.games.save(game("g2", me, 2));
      await repository.gameSummaries.save(summary("g1", me, 100));
      await repository.gameSummaries.save(summary("g2", me, 200));
      await repository.gameSummaries.save(summary("g1", me, 150));

      const kept = await repository.gameSummaries.list();
      expect(kept.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
        summary("g1", me, 150),
        summary("g2", me, 200),
      ]);
      await repository.gameSummaries.remove("g1");
      await repository.gameSummaries.remove("none");
      expect((await repository.gameSummaries.list()).map(({ id }) => id)).toEqual(["g2"]);
    });

    it("keeps a summary's transfers whole: when each was made, and its bad debt", async () => {
      await repository.games.save(game("g1", me, 1));
      const kept: GameSummary = {
        ...summary("g1", me, 100),
        transfers: [
          { from: "p1", to: "organizer", amount: cents(600), done: true, doneAt: 7 },
          { from: "p2", to: "organizer", amount: cents(300), done: false, bad: true, badAt: 9 },
          { from: "organizer", to: "p3", amount: cents(900), done: false },
        ],
      };
      await repository.gameSummaries.save(kept);

      expect(await repository.gameSummaries.list()).toEqual([kept]);
    });

    it("keeps summaries out of a backup", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.gameSummaries.save(summary("g1", me, 100));

      expect(await repository.backup.exportAll()).toEqual({ ...EMPTY, games: [game("g1", me, 1)] });
    });

    it("keeps a game's players' copies, replaced all at once and removed", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.games.save(game("g2", me, 2));
      await repository.players.save(player("p1", me, "Ann"));
      await repository.players.save(player("p2", me, "Bob"));
      await repository.playerViews.replace("g1", [view("g1", me, "p2"), view("g1", me, "p1")]);
      await repository.playerViews.replace("g2", [view("g2", me, "p1")]);
      expect(byGameAndPlayer(await repository.playerViews.list())).toEqual([
        view("g1", me, "p1"),
        view("g1", me, "p2"),
        view("g2", me, "p1"),
      ]);

      // A copy not in the new set goes, and the one in it is replaced
      await repository.playerViews.replace("g1", [view("g1", me, "p2", 100)]);
      // None at all leaves the game with none
      await repository.playerViews.replace("g2", []);
      expect(await repository.playerViews.list()).toEqual([view("g1", me, "p2", 100)]);

      await repository.playerViews.remove("g1");
      await repository.playerViews.remove("none");
      expect(await repository.playerViews.list()).toEqual([]);
    });

    it("keeps a copy's record, charges, insurance and table figures, and a copy written before it had them", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.players.save(player("p1", me, "Ann"));
      await repository.players.save(player("p2", me, "Bob"));
      await repository.playerViews.replace("g1", [view("g1", me, "p1"), oldView("g1", me, "p2")]);
      const kept = byGameAndPlayer(await repository.playerViews.list());
      expect(kept).toEqual([view("g1", me, "p1"), oldView("g1", me, "p2")]);
      expect(kept[1]).not.toHaveProperty("record");
      expect(kept[1]).not.toHaveProperty("charges");
      expect(kept[1]).not.toHaveProperty("tableBoughtChips");
      expect(kept[1]).not.toHaveProperty("differenceChips");
      expect(kept[0]).toMatchObject({ tableBoughtChips: 60000, differenceChips: 100 });

      // A copy written without its lines keeps the mark
      const marked = {
        ...oldView("g1", me, "p2"),
        tableBoughtChips: 60000,
        differenceChips: -100,
        linesLeftOut: true as const,
      };
      await repository.playerViews.replace("g1", [view("g1", me, "p1"), marked]);
      expect(byGameAndPlayer(await repository.playerViews.list())).toEqual([
        view("g1", me, "p1"),
        marked,
      ]);

      // A player with no entries or charges keeps them empty
      const empty = { ...view("g1", me, "p1"), record: [], charges: [] };
      await repository.playerViews.replace("g1", [empty]);
      expect(await repository.playerViews.list()).toEqual([empty]);
    });

    it("keeps players' copies out of a backup, and takes only copies of the game named", async () => {
      await repository.games.save(game("g1", me, 1));
      await repository.players.save(player("p1", me, "Ann"));
      await repository.playerViews.replace("g1", [view("g1", me, "p1")]);
      expect(await repository.backup.exportAll()).toEqual({
        ...EMPTY,
        games: [game("g1", me, 1)],
        players: [player("p1", me, "Ann")],
      });

      await expect(repository.playerViews.replace("g2", [view("g1", me, "p1")])).rejects.toThrow();
      expect(await repository.playerViews.list()).toEqual([view("g1", me, "p1")]);
    });

    it("keeps players' copies of each organizer apart", async () => {
      await other.games.save(game("g", them, 1));
      await other.players.save(player("p", them, "Eve"));
      await other.playerViews.replace("g", [view("g", them, "p")]);

      expect(await repository.playerViews.list()).toEqual([]);
      await repository.playerViews.remove("g");
      await expect(repository.playerViews.replace("g", [view("g", them, "p")])).rejects.toThrow(
        ForeignOrganizerError,
      );
      expect(await other.playerViews.list()).toEqual([view("g", them, "p")]);
    });

    it("hides other organizers' data from reads, and leaves it alone", async () => {
      await other.games.save(game("g", them, 1));
      await other.players.save(player("p", them, "Eve"));
      await other.ledger.append(buyIn("e", them, "g", 1));
      await other.oddsTables.save(oddsTable("t", them, "赔率", 1));
      await other.gameSummaries.save(summary("g", them, 100));

      expect(await repository.gameSummaries.list()).toEqual([]);
      await repository.gameSummaries.remove("g");
      expect(await other.gameSummaries.list()).toHaveLength(1);
      expect(await repository.games.list()).toEqual([]);
      expect(await repository.games.get("g")).toBeUndefined();
      expect(await repository.players.list()).toEqual([]);
      expect(await repository.players.get("p")).toBeUndefined();
      expect(await repository.ledger.listByGame("g")).toEqual([]);
      expect(await repository.ledger.listIds("g")).toEqual([]);
      expect(await repository.oddsTables.list()).toEqual([]);

      // Deleting by an ID of theirs deletes nothing
      await repository.oddsTables.remove("t");
      await repository.insuranceHands.remove("h");
      expect(await other.oddsTables.list()).toHaveLength(1);
    });

    it("refuses to write other organizers' data", async () => {
      await expect(repository.games.save(game("g", them, 1))).rejects.toThrow(
        ForeignOrganizerError,
      );
      await expect(repository.players.save(player("p", them, "Eve"))).rejects.toThrow(
        ForeignOrganizerError,
      );
      await expect(repository.ledger.append(buyIn("e", them, "g", 1))).rejects.toThrow(
        ForeignOrganizerError,
      );
      await expect(repository.oddsTables.save(oddsTable("t", them, "赔率", 1))).rejects.toThrow(
        ForeignOrganizerError,
      );
      await expect(repository.gameSummaries.save(summary("g", them, 100))).rejects.toThrow(
        ForeignOrganizerError,
      );
    });

    it("restores an export to an organizer with nothing kept, with identical data", async () => {
      await repository.games.save(game("g", me, 1));
      await repository.players.save(player("p", me, "Alice"));
      await repository.ledger.append(buyIn("e", me, "g", 1));
      await repository.insuranceHands.save(hand("h", me, "g", 1));
      await repository.insuranceRules.save(insuranceRule("i", me, "保险", 1));
      await repository.oddsTables.save(oddsTable("t", me, "赔率", 1));
      await repository.chargeRules.save(wageRule("w", me, "工资", 1));
      await repository.gameConfigs.save(gameConfig("c", me, "周五局", 1));
      await other.games.save(game("foreign", them, 1));
      const backup = await repository.backup.exportAll();
      expect(backup.games.map((g) => g.id)).toEqual(["g"]);

      const { repository: target, organizerId } = storage.elsewhere;
      const theirs = backupForOrganizer(backup, organizerId);
      expect(await target.backup.restore(theirs)).toEqual({ added: 8, skipped: 0 });
      expect(await target.backup.exportAll()).toEqual(theirs);
      // A second time adds nothing, and leaves the books as the first left them
      expect(await target.backup.restore(theirs)).toEqual({ added: 0, skipped: 8 });
      expect(await target.backup.exportAll()).toEqual(theirs);
    });

    it("keeps one own record through a backup restored, and through guest data brought in", async () => {
      const own = player("organizer", me, "我");
      await repository.players.ensure(own);
      await repository.players.save(player("p", me, "Alice"));
      const backup = await repository.backup.exportAll();

      // Restored to the same books: nothing added, the record as it was
      expect(await repository.backup.restore(backup)).toEqual({ added: 0, skipped: 2 });

      // Brought into books that already have their own record: theirs stays, under the one ID
      const { repository: target, organizerId } = storage.elsewhere;
      const theirs = player("organizer", organizerId, "Host");
      await target.players.ensure(theirs);
      expect(await target.backup.restore(backupForOrganizer(backup, organizerId))).toEqual({
        added: 1,
        skipped: 1,
      });
      const kept = (await target.players.list()).filter((p) => p.id === "organizer");
      expect(kept).toEqual([theirs]);

      // An older backup with no own record leaves the one there
      await target.backup.restore({ ...EMPTY, players: [player("q", organizerId, "Bob")] });
      expect((await target.players.list()).filter((p) => p.id === "organizer")).toHaveLength(1);
    });

    it("skips existing records on restore without overwriting what is kept", async () => {
      await repository.games.save({ ...game("g", me, 1), status: "settled" });
      await repository.ledger.append(buyIn("e", me, "g", 1));

      const result = await repository.backup.restore({
        ...EMPTY,
        games: [game("g", me, 1), game("new", me, 2)],
        ledgerEvents: [buyIn("e", me, "g", 99)],
      });

      expect(result).toEqual({ added: 1, skipped: 2 });
      expect((await repository.games.get("g"))?.status).toBe("settled");
      expect((await repository.ledger.listByGame("g")).map((e) => e.occurredAt)).toEqual([1]);
    });

    it("fails to restore another organizer's backup and writes nothing", async () => {
      const restore = repository.backup.restore({
        ...EMPTY,
        games: [game("mine", me, 1), game("theirs", them, 1)],
      });

      await expect(restore).rejects.toThrow(ForeignOrganizerError);
      expect(await repository.games.list()).toEqual([]);
    });
  });
}
