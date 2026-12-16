import {
  type BackupData,
  ForeignOrganizerError,
  type GameSummary,
  type OrganizerId,
  type PlayerGameView,
  type Repository,
  type RestoreResult,
} from "@holdem-knight/core";
import type { Table } from "dexie";
import type { z } from "zod";

import {
  type AccountDatabase,
  type Change,
  keysOf,
  type RemovableList,
  recordKey,
} from "./account-database";
import { gameSummarySchema, playerGameViewSchema, recordSchemas } from "./backup";
import { createDexieRepository, gameViews } from "./dexie-repository";
import {
  refuseBlocked,
  refuseCopiesUnread,
  refuseRestore,
  refuseSetAsideRecord,
  type SetAsideReader,
  setAsideIds,
  setAsideReader,
  storedSetAside,
  unreadableGames,
} from "./set-aside";
import { StorageError } from "./supabase-repository";

type Collection = keyof typeof recordSchemas;
type RecordOf<C extends Collection> = BackupData[C][number];

const COLLECTIONS = Object.keys(recordSchemas) as Collection[];

interface Hooks {
  /** Called once a change is kept on the device, to send it */
  changed(): void;
  /** Restores a backup to the account itself, which only works online (ADR 0054) */
  restore(data: BackupData): Promise<RestoreResult>;
}

/** An account's books on this device, with what the last pull could not read (ADR 0061). */
export interface AccountRepository extends Repository {
  readonly setAside: SetAsideReader;
}

/** Whether a set of books is an account's on this device: a guest's never has records set aside. */
export const isAccountRepository = (books: Repository): books is AccountRepository =>
  "setAside" in books;

/**
 * Account mode repository, written to the device first (ADR 0054). Pages read and write the
 * space's copy on this device, as a guest's books are; each write keeps, in the same transaction,
 * the change to send to the account, and a record the account would refuse fails here, as it
 * would there (ADR 0044). A backup is restored to the account itself, as only it can say what it
 * lacks, and the copy is then read again.
 */
export function createAccountRepository(
  db: AccountDatabase,
  organizerId: OrganizerId,
  { changed, restore }: Hooks,
): AccountRepository {
  const local = createDexieRepository(db, organizerId);

  function assertOwned(entity: { readonly organizerId: OrganizerId }) {
    if (entity.organizerId !== organizerId) {
      throw new ForeignOrganizerError(
        `Cannot write data belonging to another organizer: ${entity.organizerId}`,
      );
    }
  }

  /** A record as its list's schema allows it, or an error naming what does not fit. */
  function checked<C extends Collection>(collection: C, record: RecordOf<C>): RecordOf<C> {
    assertOwned(record);
    const parsed = (recordSchemas[collection] as z.ZodType).safeParse(record);
    if (!parsed.success) {
      throw new StorageError(`A record of ${collection} is not valid: ${parsed.error.message}`);
    }
    return parsed.data as RecordOf<C>;
  }

  function checkedSummary(summary: GameSummary): GameSummary {
    assertOwned(summary);
    const parsed = gameSummarySchema.safeParse(summary);
    if (!parsed.success) {
      throw new StorageError(`A game summary is not valid: ${parsed.error.message}`);
    }
    return parsed.data as GameSummary;
  }

  function checkedView(view: PlayerGameView): PlayerGameView {
    assertOwned(view);
    const parsed = playerGameViewSchema.safeParse(view);
    if (!parsed.success) {
      throw new StorageError(`A player's game view is not valid: ${parsed.error.message}`);
    }
    return parsed.data as PlayerGameView;
  }

  /**
   * Writes to the copy and keeps the change to send, both or neither. A write to a game that holds
   * records this version cannot read is refused in the same transaction, before anything is
   * written (ADR 0061).
   */
  async function write(
    tables: readonly Table[],
    change: Change,
    apply: () => Promise<unknown>,
    gameIds: readonly string[] = [],
  ) {
    await db.transaction("rw", [...tables, db.outbox, db.meta], async () => {
      await refuseBlocked(db, gameIds);
      // The device's copy of a record set aside would replace the newer one
      if (change.kind === "save") await refuseSetAsideRecord(db, change.list, change.record.id);
      // Copies the last pull could not read may be newer than these
      if (change.kind === "save" && change.list === "playerViews") await refuseCopiesUnread(db);
      await apply();
      await db.outbox.add({ keys: keysOf(change), change });
    });
    changed();
  }

  /**
   * Deletes a record of this space where the copy has it, and sends the delete. One the copy does
   * not have and has nothing waiting for is not in the account either, as far as this device
   * knows, so nothing is sent.
   */
  async function remove(list: RemovableList, id: string) {
    const table = db[list] as unknown as Table<{ readonly organizerId: OrganizerId }, string>;
    let removed = false;
    await db.transaction("rw", [table, db.outbox, db.meta], async () => {
      const there = await table.get(id);
      await refuseBlocked(db, await gameOfRemoved(list, id, there));
      await refuseSetAsideRecord(db, list, id);
      if (list === "playerViews") await refuseCopiesUnread(db);
      const waiting = (await db.outbox.where("keys").equals(recordKey(list, id)).count()) > 0;
      if (there ? there.organizerId !== organizerId : !waiting) return;
      if (there) await table.delete(id);
      const change: Change = { kind: "remove", list, id };
      await db.outbox.add({ keys: keysOf(change), change });
      removed = true;
    });
    if (removed) changed();
  }

  /** The game a deletion is of: a summary's and a game's copies go by its ID, a hand names it. */
  async function gameOfRemoved(list: RemovableList, id: string, there: unknown): Promise<string[]> {
    if (list === "gameSummaries" || list === "playerViews") return [id];
    if (list !== "insuranceHands") return [];
    const gameId = (there as { gameId?: string } | undefined)?.gameId;
    if (gameId !== undefined) return [gameId];
    // One the device does not have may be one set aside, whose row names its game
    const aside = (await storedSetAside(db)).find(
      (r) => r.collection === "insuranceHands" && r.id === id,
    );
    return aside?.gameId === undefined ? [] : [aside.gameId];
  }

  /** Games whose own document the account holds in a form this version cannot read. */
  async function unreadable(): Promise<Set<string>> {
    return unreadableGames(await storedSetAside(db));
  }

  /** A list of things saved under a name. */
  const saved = <C extends "insuranceRules" | "gameConfigs" | "oddsTables" | "chargeRules">(
    collection: C,
  ) => ({
    // An older copy of one set aside is left out: the account holds a newer one (ADR 0061)
    list: async () => {
      const [records, hidden] = await Promise.all([
        local[collection].list() as Promise<RecordOf<C>[]>,
        setAsideIds(db, collection),
      ]);
      return hidden.size === 0 ? records : records.filter(({ id }) => !hidden.has(id));
    },
    save: async (record: RecordOf<C>) => {
      const kept = checked(collection, record);
      const table = db[collection] as unknown as Table<RecordOf<C>, string>;
      await write([table], { kind: "save", list: collection, record: kept } as Change, () =>
        table.put(kept),
      );
    },
    remove: (id: string) => remove(collection, id),
  });

  return {
    games: {
      // A game the account holds in a form this version cannot read is on no list here, even
      // where the device has an older copy of it (ADR 0061)
      list: async () => {
        const [games, hidden] = await Promise.all([local.games.list(), unreadable()]);
        return hidden.size === 0 ? games : games.filter(({ id }) => !hidden.has(id));
      },
      get: async (id) => ((await unreadable()).has(id) ? undefined : local.games.get(id)),
      save: async (game) => {
        const record = checked("games", game);
        await write(
          [db.games],
          { kind: "save", list: "games", record },
          () => db.games.put(record),
          [record.id],
        );
      },
    },
    players: {
      list: local.players.list,
      get: local.players.get,
      save: async (player) => {
        const record = checked("players", player);
        await write([db.players], { kind: "save", list: "players", record }, () =>
          db.players.put(record),
        );
      },
      // Sent as itself: the account keeps the record it has, whichever device made it first
      ensure: async (player) => {
        const record = checked("players", player);
        let made = false;
        const kept = await db.transaction("rw", db.players, db.outbox, db.meta, async () => {
          const there = await db.players.get(record.id);
          if (there) {
            if (there.organizerId !== organizerId) {
              throw new ForeignOrganizerError(`Record ${record.id} is another's`);
            }
            return there;
          }
          // The account has it already, in a form this version cannot read: nothing is made or
          // sent, as sending it could only find the newer one there (ADR 0061)
          await refuseSetAsideRecord(db, "players", record.id);
          const change: Change = { kind: "ensure", record };
          await db.players.add(record);
          await db.outbox.add({ keys: keysOf(change), change });
          made = true;
          return record;
        });
        if (made) changed();
        return kept;
      },
    },
    ledger: {
      listByGame: local.ledger.listByGame,
      listIds: local.ledger.listIds,
      append: async (event) => {
        const record = checked("ledgerEvents", event);
        await write(
          [db.ledgerEvents],
          { kind: "append", events: [record] },
          () => db.ledgerEvents.add(record),
          [record.gameId],
        );
      },
      appendAll: async (events) => {
        const records = events.map((event) => checked("ledgerEvents", event));
        await write(
          [db.ledgerEvents],
          { kind: "append", events: records },
          () => db.ledgerEvents.bulkAdd(records),
          [...new Set(records.map(({ gameId }) => gameId))],
        );
      },
    },
    insuranceRules: saved("insuranceRules"),
    insuranceHands: {
      listByGame: local.insuranceHands.listByGame,
      save: async (hand) => {
        const record = checked("insuranceHands", hand);
        await write(
          [db.insuranceHands],
          { kind: "save", list: "insuranceHands", record },
          () => db.insuranceHands.put(record),
          [record.gameId],
        );
      },
      remove: (id) => remove("insuranceHands", id),
    },
    gameConfigs: saved("gameConfigs"),
    oddsTables: saved("oddsTables"),
    chargeRules: saved("chargeRules"),
    gameSummaries: {
      list: local.gameSummaries.list,
      save: async (summary) => {
        const record = checkedSummary(summary);
        await write(
          [db.gameSummaries],
          { kind: "save", list: "gameSummaries", record },
          () => db.gameSummaries.put(record),
          [record.id],
        );
      },
      remove: (gameId) => remove("gameSummaries", gameId),
    },
    playerViews: {
      list: local.playerViews.list,
      // A game's copies go as one record, and a game with none has no record
      replace: async (gameId, views) => {
        const record = gameViews(organizerId, gameId, views.map(checkedView));
        if (record.views.length === 0) return remove("playerViews", gameId);
        await write(
          [db.playerViews],
          { kind: "save", list: "playerViews", record },
          () => db.playerViews.put(record),
          [gameId],
        );
      },
      remove: (gameId) => remove("playerViews", gameId),
    },
    backup: {
      // What is on the device, sent or not
      exportAll: local.backup.exportAll,
      restore: async (data) => {
        // Not while records are set aside: what it adds could belong to a locked game (ADR 0061)
        await refuseRestore(db);
        // Checked here first, so a backup that is not this space's writes nothing at all
        const books = Object.fromEntries(
          COLLECTIONS.map((collection) => [
            collection,
            data[collection].map((record) => checked(collection, record)),
          ]),
        ) as unknown as BackupData;
        return restore(books);
      },
    },
    setAside: setAsideReader(db),
  };
}
