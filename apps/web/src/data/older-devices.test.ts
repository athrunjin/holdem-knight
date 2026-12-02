/**
 * What a device on 2026.12.02.4 does with a player's pause (ADR 0062, spec 6 b). That version's
 * ledger events are frozen below. Its reader is this version's, from ADR 0061, with the event
 * schema narrowed to those types, as that version's schema was: a row of any other type is set
 * aside and locks its game. Measured once against the local Supabase with the code of `3006679`
 * itself; this keeps it from quietly stopping to hold.
 */
import "fake-indexeddb/auto";

import { cents, type Game, type LedgerEvent } from "@holdem-knight/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as Backup from "./backup";

/**
 * Every ledger event type 2026.12.02.4 (`3006679`) reads, and whether the reader is narrowed to
 * them. Hoisted, so the mock below and the tests read the one list. Frozen: never add to it.
 */
const { EVENT_TYPES_2026_12_02_4, older } = vi.hoisted(() => ({
  EVENT_TYPES_2026_12_02_4: [
    "buy_in",
    "rebuy",
    "cash_out",
    "stack_set",
    "reversal",
    "insurance_buy",
    "insurance_settle",
    "rake",
  ] as const,
  older: { on: false },
}));

/** The types a player's pause writes. */
const PAUSE_TYPES = ["seat_pause", "seat_resume"] as const;

// While `older.on`, the account's reader takes only the events 2026.12.02.4 took
vi.mock("./backup", async (importOriginal) => {
  const actual = await importOriginal<typeof Backup>();
  const known = new Set<string>(EVENT_TYPES_2026_12_02_4);
  return {
    ...actual,
    recordSchemas: {
      ...actual.recordSchemas,
      ledgerEvents: actual.recordSchemas.ledgerEvents.refine(
        (event) => !older.on || known.has(event.type),
      ),
    },
  };
});

const { recordSchemas } = await import("./backup");
const { createAccountDatabase } = await import("./account-database");
const { createAccountRepository } = await import("./account-repository");
const { LockedGameError, storedSetAside } = await import("./set-aside");
const { createSupabaseRemote } = await import("./supabase-remote");
const { createSync, memoryLock } = await import("./sync");

const SPACE = "space";
const opened: Dexie[] = [];
afterEach(async () => {
  older.on = false;
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

type Row = Record<string, unknown>;

/** Reads of each table answered with its rows, as the API would, filtered by `eq`. */
function stubClient(tables: Record<string, Row[]>): SupabaseClient {
  const query = (rows: Row[]) => {
    let kept = rows;
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        if (column !== "organizer_id" && column !== "collection") {
          kept = kept.filter((row) => row[column] === value);
        }
        return builder;
      },
      order: () => builder,
      range: async (from: number, to: number) => ({
        data: kept.slice(from, to + 1),
        error: null,
        status: 200,
      }),
      maybeSingle: async () => ({ data: kept[0] ?? null, error: null, status: 200 }),
    };
    return builder;
  };
  return { from: (table: string) => query(tables[table] ?? []) } as unknown as SupabaseClient;
}

const game = (id: string): Game => ({
  id,
  organizerId: SPACE,
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "open",
  createdAt: 1,
});

const event = (id: string, gameId: string, more: Record<string, unknown>) =>
  ({ id, organizerId: SPACE, gameId, occurredAt: 1, ...more }) as LedgerEvent;
const buyIn = (id: string, gameId: string) =>
  event(id, gameId, { type: "buy_in", playerId: "xiaobai", chips: 1000 });
const eventRow = (e: LedgerEvent): Row => ({ id: e.id, game_id: e.gameId, data: e });

describe("a player's pause on 2026.12.02.4", () => {
  it("writes types outside what that version reads, which this version reads", () => {
    for (const type of PAUSE_TYPES) {
      expect(EVENT_TYPES_2026_12_02_4).not.toContain(type);
    }
    // This version reads every type that one did, and the pause besides
    for (const type of [...EVENT_TYPES_2026_12_02_4, ...PAUSE_TYPES]) {
      const shape =
        type === "reversal"
          ? { reversedEventId: "x" }
          : type === "insurance_buy"
            ? {
                playerId: "p",
                chips: 1,
                payoutChips: 2,
                outs: 1,
                oddsHundredths: 200,
                street: "turn",
              }
            : type === "insurance_settle"
              ? { purchaseId: "x", playerId: "p", hit: false, chips: 0 }
              : type === "rake"
                ? { playerId: "rake", chips: 5 }
                : type === "seat_pause" || type === "seat_resume"
                  ? { playerId: "p" }
                  : { playerId: "p", chips: 1 };
      const parsed = recordSchemas.ledgerEvents.safeParse({
        ...event("e", "g", {}),
        type,
        ...shape,
      });
      expect(parsed.success, type).toBe(true);
    }
  });

  it("sets the pause and resume aside, locks that game, and leaves the rest of the space working", async () => {
    older.on = true;
    const remote = createSupabaseRemote(
      stubClient({
        games: [game("paused"), game("other")].map((g) => ({ id: g.id, data: g })),
        ledger_events: [
          buyIn("p-buy", "paused"),
          event("p-pause", "paused", { type: "seat_pause", playerId: "xiaobai", occurredAt: 2 }),
          event("p-resume", "paused", { type: "seat_resume", playerId: "xiaobai", occurredAt: 3 }),
          buyIn("o-buy", "other"),
        ].map(eventRow),
      }),
      SPACE,
    );
    const db = createAccountDatabase(SPACE, `test-older-${crypto.randomUUID()}`);
    opened.push(db);
    const sync = createSync({ db, remote, lock: memoryLock(), lockName: db.name });
    const repository = createAccountRepository(db, SPACE, {
      changed: () => undefined,
      restore: () => Promise.reject(new Error("No restore on this device")),
    });
    sync.start();

    // The pull succeeds and sets both events aside under their game
    expect(await sync.pull()).not.toBe("discarded");
    expect(await sync.pulled()).toBe(true);
    expect(await storedSetAside(db)).toEqual([
      { collection: "ledgerEvents", id: "p-pause", gameId: "paused" },
      { collection: "ledgerEvents", id: "p-resume", gameId: "paused" },
    ]);
    const state = await repository.setAside.read();
    expect(state.locked).toEqual(new Set(["paused"]));
    expect(state.unreadable).toEqual(new Set());
    expect((await repository.ledger.listByGame("paused")).map(({ id }) => id)).toEqual(["p-buy"]);

    // The game is read-only: a ledger append and a save are refused, and nothing waits to be sent
    await expect(repository.ledger.append(buyIn("p-again", "paused"))).rejects.toBeInstanceOf(
      LockedGameError,
    );
    await expect(
      repository.games.save({ ...game("paused"), status: "settling" }),
    ).rejects.toBeInstanceOf(LockedGameError);
    expect(await db.outbox.count()).toBe(0);

    // A step that has to reach the account runs
    await expect(sync.online(async () => "ran")).resolves.toBe("ran");

    // The other game read whole, and records and saves, waiting to be sent
    expect((await repository.ledger.listByGame("other")).map(({ id }) => id)).toEqual(["o-buy"]);
    await repository.ledger.append(buyIn("o-again", "other"));
    await repository.games.save({ ...game("other"), status: "settling" });
    expect(await db.outbox.count()).toBe(2);
  });
});
