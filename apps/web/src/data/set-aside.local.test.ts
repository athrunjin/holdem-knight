/**
 * Records a newer version wrote, read by this one against the local Supabase (`pnpm db:start`,
 * then `pnpm test:local`): the rows are put straight into the database, as a newer app would
 * have written them, and the device reads what it can and locks the rest (ADR 0061).
 */
import "fake-indexeddb/auto";

import { cents, type Game, type GameSummary, type LedgerEvent } from "@holdem-knight/core";
import { createClient } from "@supabase/supabase-js";
import Dexie from "dexie";
import { afterAll, describe, expect, it } from "vitest";

import { TERMS_VERSION } from "@/lib/terms";
import { createAccountDatabase } from "./account-database";
import { createAccountRepository } from "./account-repository";
import { LockedGameError, NOTHING_SET_ASIDE } from "./set-aside";
import { createSupabaseRemote } from "./supabase-remote";
import { createSync, memoryLock } from "./sync";

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicKey } = import.meta.env;
const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
/** For making accounts, writing what a newer version would and clearing them away. */
const admin = createClient(url, import.meta.env.SUPABASE_SECRET_KEY, quiet);
const password = `pw-${crypto.randomUUID()}`;
const made: string[] = [];
const opened: Dexie[] = [];

async function account() {
  const email = `set-aside-${crypto.randomUUID()}@example.com`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: "新版记录", terms_version: TERMS_VERSION },
  });
  if (created.error) throw created.error;
  made.push(created.data.user.id);
  return email;
}

/** A device signed in to the account, with its books, read once as a first opening does. */
async function device(email: string) {
  const client = createClient(url, publicKey, quiet);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const spaces = await client.from("organizers").select("id");
  const space = spaces.data?.[0]?.id as string;
  const db = createAccountDatabase(space, `test-set-aside-${crypto.randomUUID()}`);
  opened.push(db);
  const remote = createSupabaseRemote(client, space);
  const sync = createSync({
    db,
    remote,
    lock: memoryLock(),
    lockName: db.name,
    later: () => () => {},
  });
  const repository = createAccountRepository(db, space, {
    changed: () => void sync.flush(),
    restore: (data) => sync.online(() => remote.restore(data)),
  });
  sync.start();
  return { space, db, sync, repository };
}

const game = (space: string, id: string, more: Record<string, unknown> = {}) => ({
  id,
  organizerId: space,
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "open",
  createdAt: Date.UTC(2026, 11, 2, 12),
  timeZone: "Asia/Shanghai",
  ...more,
});

const buyIn = (space: string, gameId: string, id: string): LedgerEvent => ({
  id,
  organizerId: space,
  gameId,
  occurredAt: Date.UTC(2026, 11, 2, 12, 5),
  type: "buy_in",
  playerId: "__organizer__",
  chips: 1000,
});

const summary = (space: string, gameId: string): GameSummary => ({
  id: gameId,
  organizerId: space,
  basis: "[]",
  startedAt: 1,
  day: "2026-12-02",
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

/** Rows as a newer version writes them, past the app's checks. */
async function putStraight(table: string, rows: Record<string, unknown>[]) {
  const { error } = await admin.from(table).insert(rows);
  if (error) throw error;
}

describe("records from a newer version", () => {
  it("reads what it can, locks the rest, and opens again once they are gone", async () => {
    const email = await account();
    const first = await device(email);
    const { space, repository, sync, db } = first;
    expect(await sync.pull()).not.toBe("discarded");

    // An untouched game and a game that will hold a newer event, written by this version
    await repository.games.save(game(space, "g") as Game);
    await repository.games.save(game(space, "f1") as Game);
    await repository.games.save(game(space, "f3") as Game);
    await repository.ledger.append(buyIn(space, "f1", "f1-buy"));
    expect(await sync.flush()).toBe("sent");
    const pulledBefore = (await db.meta.get("pulled")) as { at: number };

    // (a) a game, (b) a ledger event and (c) an insurance hand this version cannot read
    await putStraight("games", [
      { organizer_id: space, id: "f2", data: game(space, "f2", { status: "future" }) },
    ]);
    await putStraight("ledger_events", [
      {
        organizer_id: space,
        id: "f1-future",
        data: { ...buyIn(space, "f1", "f1-future"), type: "future_event", chips: undefined },
      },
    ]);
    await putStraight("insurance_hands", [
      {
        organizer_id: space,
        id: "f3-hand",
        data: {
          id: "f3-hand",
          organizerId: space,
          gameId: "f3",
          status: "open",
          step: "future_step",
          players: [],
          pools: [0],
          board: [],
          purchases: [],
          declined: [],
          createdAt: 1,
        },
      },
    ]);

    // The pull succeeds, and 上次同步 moves
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await sync.pull()).not.toBe("discarded");
    const pulledAfter = (await db.meta.get("pulled")) as { at: number };
    expect(pulledAfter.at).toBeGreaterThan(pulledBefore.at);
    const state = await repository.setAside.read();
    expect(state.unreadable).toEqual(new Set(["f2"]));
    expect(state.locked).toEqual(new Set(["f1", "f3"]));
    expect(await repository.games.get("f2")).toBeUndefined();
    expect((await repository.games.list()).map(({ id }) => id).sort()).toEqual(["f1", "f3", "g"]);
    // What could be read of f1 is there
    expect((await repository.ledger.listByGame("f1")).map(({ id }) => id)).toEqual(["f1-buy"]);

    // f1 refuses a buy-in, a settlement and a summary; nothing waits to be sent
    await expect(repository.ledger.append(buyIn(space, "f1", "f1-again"))).rejects.toBeInstanceOf(
      LockedGameError,
    );
    await expect(
      repository.games.save(game(space, "f1", { status: "settling" }) as Game),
    ).rejects.toBeInstanceOf(LockedGameError);
    await expect(repository.gameSummaries.save(summary(space, "f1"))).rejects.toBeInstanceOf(
      LockedGameError,
    );
    await expect(repository.insuranceHands.remove("f3-hand")).rejects.toBeInstanceOf(
      LockedGameError,
    );
    expect(await db.outbox.count()).toBe(0);

    // The untouched game records and settles
    await repository.ledger.append(buyIn(space, "g", "g-buy"));
    await repository.games.save(game(space, "g", { status: "settled" }) as Game);
    await repository.gameSummaries.save(summary(space, "g"));
    expect(await sync.flush()).toBe("sent");
    const there = await admin.from("games").select("data").eq("organizer_id", space).eq("id", "g");
    expect((there.data?.[0]?.data as Game | undefined)?.status).toBe("settled");

    // A step that has to reach the account runs
    await expect(sync.online(async () => "ran")).resolves.toBe("ran");

    // A first opening on another device reads the books whole
    const second = await device(email);
    expect(await second.sync.pulled()).toBe(false);
    expect(await second.sync.pull()).not.toBe("discarded");
    expect(await second.sync.pulled()).toBe(true);
    expect((await second.repository.setAside.read()).locked).toEqual(new Set(["f1", "f3"]));

    // Once the newer records are gone, the next pull clears the list and f1 records again
    for (const [table, id] of [
      ["games", "f2"],
      ["ledger_events", "f1-future"],
      ["insurance_hands", "f3-hand"],
    ] as const) {
      const { error } = await admin.from(table).delete().eq("organizer_id", space).eq("id", id);
      if (error) throw error;
    }
    await sync.pull();
    expect(await repository.setAside.read()).toBe(NOTHING_SET_ASIDE);
    await repository.ledger.append(buyIn(space, "f1", "f1-again"));
    expect(await sync.flush()).toBe("sent");
  });
});

afterAll(async () => {
  for (const db of opened) {
    db.close();
    await Dexie.delete(db.name);
  }
  await Promise.all(made.map((id) => admin.auth.admin.deleteUser(id)));
});
