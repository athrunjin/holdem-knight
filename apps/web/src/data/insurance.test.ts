import "fake-indexeddb/auto";

import {
  blankInsuranceHand,
  cents,
  type Game,
  INSURANCE_PLAYER_ID,
  type InsuranceHand,
  type LedgerEvent,
  type Repository,
  summarizeByPlayer,
} from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAccountDatabase } from "./account-database";
import { createAccountRepository } from "./account-repository";
import { createDexieRepository, createGuestDatabase } from "./dexie-repository";
import { createFakeServer, type FakeServer } from "./fake-remote";
import { createSync, memoryLock } from "./sync";

const SPACE = "space";
vi.mock(".", () => ({ repository: {}, currentOrganizerId: () => SPACE }));

const { finishInsuranceHand } = await import("./insurance");

const opened: Dexie[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const game: Game = {
  id: "g",
  organizerId: SPACE,
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "open",
  createdAt: 1,
};

const buyIn = (id: string, playerId: string): LedgerEvent => ({
  id,
  organizerId: SPACE,
  gameId: "g",
  occurredAt: 1,
  type: "buy_in",
  playerId,
  chips: 1000,
});

/** A hand worked from outs, with one cover that hit: 100 of premium, 800 paid. */
const hand = (hit: boolean): InsuranceHand => ({
  ...blankInsuranceHand({ id: "h1", organizerId: SPACE, gameId: "g", createdAt: 5 }),
  step: "summary",
  players: [
    { playerId: "xiaobai", chips: 500, cover: false, cards: [] },
    { playerId: "ajie", chips: 500, cover: false, cards: [] },
  ],
  quick: { leaders: { river: "xiaobai" } },
  purchases: [
    {
      id: "p1",
      offerKey: "river:xiaobai",
      playerId: "xiaobai",
      street: "river",
      outs: [],
      outsCount: 4,
      oddsHundredths: 800,
      premiumChips: 100,
      payoutChips: 800,
      hit,
    },
  ],
});

const finish = (books: Repository, at: number, hit = true) =>
  finishInsuranceHand(
    books,
    "g",
    {
      hand: hand(hit),
      handChips: 1000,
      syncPlayerIds: ["xiaobai", "ajie"],
      seatExtraChips: 0,
      syncSeatBuyIns: true,
      syncSeatChips: true,
    },
    at,
  );

const seat = (events: readonly LedgerEvent[]) =>
  summarizeByPlayer(events).find((p) => p.playerId === INSURANCE_PLAYER_ID);
const count = (events: readonly LedgerEvent[], type: LedgerEvent["type"]) =>
  events.filter((e) => e.type === type).length;

describe("finishInsuranceHand", () => {
  it("writes the hand's money once, and nothing more when asked again", async () => {
    const db = createGuestDatabase(`test-insurance-${crypto.randomUUID()}`);
    opened.push(db);
    const books = createDexieRepository(db, SPACE);
    await books.games.save(game);
    await books.ledger.appendAll([
      buyIn("b1", "xiaobai"),
      buyIn("b2", "ajie"),
      buyIn("b3", INSURANCE_PLAYER_ID),
    ]);
    await finish(books, 10);
    const once = await books.ledger.listByGame("g");
    await finish(books, 20);
    expect(await books.ledger.listByGame("g")).toEqual(once);
    expect(count(once, "insurance_buy")).toBe(1);
    expect(count(once, "insurance_settle")).toBe(1);
    expect((await books.insuranceHands.listByGame("g"))[0]?.status).toBe("done");
  });

  describe("on two devices of one account", () => {
    function device(server: FakeServer) {
      const db = createAccountDatabase(SPACE, `test-insurance-${crypto.randomUUID()}`);
      opened.push(db);
      const sync = createSync({ db, remote: server, lock: memoryLock(), lockName: db.name });
      const books = createAccountRepository(db, SPACE, {
        changed: () => undefined,
        restore: (data) => sync.online(() => server.restore(data)),
      });
      sync.start();
      return { sync, books };
    }

    /** Both devices hold the game, its seats and the open hand, as the account has them. */
    async function both() {
      const server = createFakeServer(SPACE);
      const a = device(server);
      const b = device(server);
      await a.books.games.save(game);
      await a.books.ledger.appendAll([
        buyIn("b1", "xiaobai"),
        buyIn("b2", "ajie"),
        buyIn("b3", INSURANCE_PLAYER_ID),
      ]);
      await a.books.insuranceHands.save(hand(true));
      await a.sync.flush();
      await b.sync.pull();
      return { server, a, b };
    }

    it("counts a hand finished on both before either was sent once", async () => {
      const { server, a, b } = await both();
      // A finishes with no network, then B, which has not seen A's records
      await finish(a.books, 10);
      await finish(b.books, 20);
      await a.sync.flush();
      await b.sync.flush();
      await a.sync.pull();
      await b.sync.pull();

      const held = server.snapshot().books.ledgerEvents.filter((e) => e.gameId === "g");
      expect(count(held, "insurance_buy")).toBe(1);
      expect(count(held, "insurance_settle")).toBe(1);
      // 1,000 bought, 100 of premium in, 800 paid, and one hand of 1,000 added to pay it
      expect(seat(held)).toMatchObject({ boughtChips: 1000, stackChips: 300 });
      // Both devices read what the account holds
      const byId = (events: readonly LedgerEvent[]) =>
        [...events].sort((x, y) => x.id.localeCompare(y.id));
      expect(byId(await a.books.ledger.listByGame("g"))).toEqual(byId(held));
      expect(byId(await b.books.ledger.listByGame("g"))).toEqual(byId(held));
    });

    it("keeps the result that reached the account first where the two differ", async () => {
      const { server, a, b } = await both();
      await finish(a.books, 10, true);
      await finish(b.books, 20, false);
      await b.sync.flush();
      await a.sync.flush();
      await a.sync.pull();

      const held = server.snapshot().books.ledgerEvents.filter((e) => e.gameId === "g");
      expect(held.filter((e) => e.type === "insurance_settle")).toEqual([
        expect.objectContaining({ hit: false, chips: 0 }),
      ]);
      expect(seat(held)).toMatchObject({ boughtChips: 1000, stackChips: 1100 });
      const mine = await a.books.ledger.listByGame("g");
      expect(seat(mine)).toMatchObject({ boughtChips: 1000, stackChips: 1100 });
    });
  });
});
