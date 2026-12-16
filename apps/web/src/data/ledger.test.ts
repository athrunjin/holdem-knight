import "fake-indexeddb/auto";

import { cents, type Game, type LedgerEvent, type Repository } from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAccountDatabase } from "./account-database";
import { createAccountRepository } from "./account-repository";
import { createDexieRepository, createGuestDatabase } from "./dexie-repository";
import { createFakeServer } from "./fake-remote";
import { LockedGameError } from "./set-aside";
import { createSync, memoryLock } from "./sync";

const SPACE = "space";
vi.mock(".", () => ({ repository: {}, currentOrganizerId: () => SPACE }));

const { writeEvent, writeLeave, writeReturns, writeSeatPause } = await import("./ledger");

const opened: Dexie[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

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

const event = (id: string, occurredAt: number, more: Record<string, unknown>) =>
  ({ id, organizerId: SPACE, gameId: "g", occurredAt, ...more }) as LedgerEvent;
const buyIn = (id: string, playerId: string, occurredAt = 1) =>
  event(id, occurredAt, { type: "buy_in", playerId, chips: 1000 });

function guest() {
  const db = createGuestDatabase(`test-seat-pause-${crypto.randomUUID()}`);
  opened.push(db);
  return createDexieRepository(db, SPACE);
}

async function seated(books: Repository, status: Game["status"] = "open") {
  await books.games.save(game("g", { status }));
  await books.ledger.appendAll([
    buyIn("b1", "xiaobai"),
    buyIn("b2", "organizer"),
    buyIn("b3", "insurance"),
    buyIn("b4", "gone"),
    event("b5", 2, { type: "cash_out", playerId: "gone", chips: 900 }),
  ]);
}

const pauses = async (books: Repository) =>
  (await books.ledger.listByGame("g"))
    .filter((e) => e.type === "seat_pause" || e.type === "seat_resume")
    .map((e) =>
      e.type === "seat_pause" || e.type === "seat_resume" ? `${e.type}:${e.playerId}` : "",
    );

describe("writeSeatPause", () => {
  it("pauses a seated player, and resumes them, one event each with no chips", async () => {
    const books = guest();
    await seated(books);
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: true }, 10);
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: false }, 20);
    const written = (await books.ledger.listByGame("g")).slice(-2);
    expect(written).toEqual([
      expect.objectContaining({ type: "seat_pause", playerId: "xiaobai", occurredAt: 10 }),
      expect.objectContaining({ type: "seat_resume", playerId: "xiaobai", occurredAt: 20 }),
    ]);
    for (const e of written) expect(e).not.toHaveProperty("chips");
  });

  it("writes nothing where the stored state already is the one asked for", async () => {
    const books = guest();
    await seated(books);
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: false }, 10);
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: true }, 20);
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: true }, 30);
    expect(await pauses(books)).toEqual(["seat_pause:xiaobai"]);
  });

  it("writes nothing for a player not seated, a seat or the organizer", async () => {
    const books = guest();
    await seated(books);
    for (const playerId of ["gone", "nobody", "organizer", "insurance", "rake"]) {
      await writeSeatPause(books, "g", { playerId, pause: true }, 10);
    }
    expect(await pauses(books)).toEqual([]);
  });

  it("writes nothing in a game missing, settled or deleted, and writes in one settling", async () => {
    const books = guest();
    await writeSeatPause(books, "nothing", { playerId: "xiaobai", pause: true }, 10);
    await seated(books);
    for (const status of ["settled", "deleted"] as const) {
      await books.games.save(game("g", { status }));
      await writeSeatPause(books, "g", { playerId: "xiaobai", pause: true }, 10);
      expect(await pauses(books)).toEqual([]);
    }
    await books.games.save(game("g", { status: "settling" }));
    await writeSeatPause(books, "g", { playerId: "xiaobai", pause: true }, 10);
    expect(await pauses(books)).toEqual(["seat_pause:xiaobai"]);
  });

  describe("signed in", () => {
    function device() {
      const db = createAccountDatabase(SPACE, `test-seat-pause-${crypto.randomUUID()}`);
      opened.push(db);
      const server = createFakeServer(SPACE);
      const sync = createSync({ db, remote: server, lock: memoryLock(), lockName: db.name });
      const repository = createAccountRepository(db, SPACE, {
        changed: () => undefined,
        restore: (data) => sync.online(() => server.restore(data)),
      });
      sync.start();
      return { db, server, sync, repository };
    }

    it("queues the event in the outbox while offline, and sends it once online", async () => {
      const { db, server, sync, repository } = device();
      await seated(repository);
      await sync.flush();
      await writeSeatPause(repository, "g", { playerId: "xiaobai", pause: true }, 10);
      // Not sent yet: the write is on the device and waits in the outbox
      expect(await db.outbox.count()).toBe(1);
      expect(server.snapshot().books.ledgerEvents.some((e) => e.type === "seat_pause")).toBe(false);
      expect(await sync.flush()).toBe("sent");
      expect(server.snapshot().books.ledgerEvents.filter((e) => e.type === "seat_pause")).toEqual([
        expect.objectContaining({ playerId: "xiaobai", occurredAt: 10 }),
      ]);
    });

    it("is refused on a locked game like any other ledger append (ADR 0061)", async () => {
      const { db, server, sync, repository } = device();
      await seated(repository);
      await sync.flush();
      server.setAside = [{ collection: "ledgerEvents", id: "newer", gameId: "g" }];
      await sync.pull();
      await expect(
        writeSeatPause(repository, "g", { playerId: "xiaobai", pause: true }, 10),
      ).rejects.toBeInstanceOf(LockedGameError);
      expect(await db.outbox.count()).toBe(0);
      expect(await pauses(repository)).toEqual([]);
    });
  });
});

describe("taking a record back twice", () => {
  const reversals = async (books: Repository) =>
    (await books.ledger.listByGame("g")).flatMap((e) =>
      e.type === "reversal" ? [e.reversedEventId] : [],
    );

  it("returns a player once, and writes nothing for one already back at the table", async () => {
    const books = guest();
    await seated(books);
    await writeReturns(books, "g", ["gone"], 10);
    await writeReturns(books, "g", ["gone"], 11);
    await writeReturns(books, "g", ["gone", "xiaobai"], 12);
    expect(await reversals(books)).toEqual(["b5"]);
  });

  it("takes back one cash-out once for a player named twice", async () => {
    const books = guest();
    await seated(books);
    await writeReturns(books, "g", ["gone", "gone"], 10);
    expect(await reversals(books)).toEqual(["b5"]);
  });

  it("does not take back a record already taken back", async () => {
    const books = guest();
    await seated(books);
    const reversal = (id: string): LedgerEvent =>
      event(id, 10, { type: "reversal", reversedEventId: "b1" });
    await writeEvent(books, reversal("r1"));
    await writeEvent(books, reversal("r2"));
    await writeEvent(books, event("r3", 11, { type: "reversal", reversedEventId: "b2" }));
    expect(await reversals(books)).toEqual(["b1", "b2"]);
  });
});

describe("writeLeave", () => {
  const cashOuts = async (books: Repository) =>
    (await books.ledger.listByGame("g")).flatMap((e) =>
      e.type === "cash_out" ? [`${e.playerId}:${e.chips}`] : [],
    );

  it("cashes a seated player out once, however often it is asked", async () => {
    const books = guest();
    await seated(books);
    await writeLeave(books, "g", { playerId: "xiaobai", chips: 1200 }, 10);
    await writeLeave(books, "g", { playerId: "xiaobai", chips: 1200 }, 11);
    expect(await cashOuts(books)).toEqual(["gone:900", "xiaobai:1200"]);
  });

  it("cashes a player out again once they are back at the table", async () => {
    const books = guest();
    await seated(books);
    await writeLeave(books, "g", { playerId: "xiaobai", chips: 1200 }, 10);
    await writeReturns(books, "g", ["xiaobai"], 11);
    await writeLeave(books, "g", { playerId: "xiaobai", chips: 800 }, 12);
    expect(await cashOuts(books)).toEqual(["gone:900", "xiaobai:1200", "xiaobai:800"]);
  });

  it("writes nothing for a player not at the table", async () => {
    const books = guest();
    await seated(books);
    for (const playerId of ["gone", "nobody"]) {
      await writeLeave(books, "g", { playerId, chips: 100 }, 10);
    }
    expect(await cashOuts(books)).toEqual(["gone:900"]);
  });
});
