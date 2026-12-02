/**
 * Records of an account that this version cannot read (ADR 0061): a newer version wrote them, with
 * a type, status or step this one does not know. A read sets them aside and reads the rest, and
 * the device keeps the list of them per space. What they belong to is worked out here: games that
 * cannot be read at all, and games that are read-only on this device until it updates.
 */
import { liveQuery } from "dexie";

import type { AccountDatabase, BookList } from "./account-database";

/** One record the account holds that did not fit its list's schema here. */
export interface SetAsideRecord {
  readonly collection: BookList;
  /** The record's ID; for a game's summary and its players' copies, the game's */
  readonly id: string;
  /** The game it belongs to, where its row says, as a string and nothing more */
  readonly gameId?: string;
}

/** Lists whose records are a game's, or belong to one. */
const OF_A_GAME = new Set<BookList>(["ledgerEvents", "insuranceHands"]);
/** Lists kept under the game's own ID. */
const BY_GAME = new Set<BookList>(["gameSummaries", "playerViews"]);

/** Games whose own document was set aside: they are on no list of this device. */
export function unreadableGames(records: readonly SetAsideRecord[]): Set<string> {
  return new Set(records.flatMap((r) => (r.collection === "games" ? [r.id] : [])));
}

/**
 * Games that are read-only on this device: with a ledger event or insurance hand set aside, a
 * summary or players' copy set aside (writing them again would replace the newer one), or whose
 * own document was set aside while the device still holds an older copy of it. A game both locked
 * and unreadable is not shown, and takes no write either way.
 */
export function lockedGames(
  records: readonly SetAsideRecord[],
  heldGameIds: ReadonlySet<string>,
): Set<string> {
  return new Set(
    records.flatMap((r) => {
      if (OF_A_GAME.has(r.collection)) return r.gameId === undefined ? [] : [r.gameId];
      if (BY_GAME.has(r.collection)) return [r.gameId ?? r.id];
      return r.collection === "games" && heldGameIds.has(r.id) ? [r.id] : [];
    }),
  );
}

/** Every game a set-aside record touches: none of them takes a write on this device. */
export function blockedGames(records: readonly SetAsideRecord[]): Set<string> {
  const all = lockedGames(records, unreadableGames(records));
  for (const id of unreadableGames(records)) all.add(id);
  return all;
}

/**
 * Saved settings set aside (players and what is saved under a name): not shown, they lock
 * nothing, and count for the notice.
 */
export function setAsideSettings(records: readonly SetAsideRecord[]): number {
  return records.filter(
    (r) => r.collection !== "games" && !OF_A_GAME.has(r.collection) && !BY_GAME.has(r.collection),
  ).length;
}

/** What a page needs to know of the records set aside in the books in use. */
export interface SetAsideState {
  readonly records: readonly SetAsideRecord[];
  readonly unreadable: ReadonlySet<string>;
  readonly locked: ReadonlySet<string>;
  /** Locked or unreadable: takes no write */
  readonly blocked: ReadonlySet<string>;
  /** Anything at all is set aside */
  readonly any: boolean;
  /**
   * The last pull could not read the players' copies, so no copy is written for any game until
   * one does. It locks no game and shows no notice by itself
   */
  readonly copiesUnread: boolean;
}

export const NOTHING_SET_ASIDE: SetAsideState = {
  records: [],
  unreadable: new Set(),
  locked: new Set(),
  blocked: new Set(),
  any: false,
  copiesUnread: false,
};

export function setAsideState(
  records: readonly SetAsideRecord[],
  heldGameIds: ReadonlySet<string>,
  copiesUnread = false,
): SetAsideState {
  if (records.length === 0) {
    return copiesUnread ? { ...NOTHING_SET_ASIDE, copiesUnread } : NOTHING_SET_ASIDE;
  }
  return {
    records,
    unreadable: unreadableGames(records),
    locked: lockedGames(records, heldGameIds),
    blocked: blockedGames(records),
    any: true,
    copiesUnread,
  };
}

/** A write to a game that is locked or unreadable on this device, refused before anything is written. */
export class LockedGameError extends Error {
  override readonly name = "LockedGameError";

  constructor(readonly gameId: string) {
    super(`Game ${gameId} holds records from a newer version and is read-only on this device`);
  }
}

/**
 * A save or removal of a record the account holds in a form this version cannot read: the device's
 * older copy would replace or delete the newer one. It locks nothing else.
 */
export class SetAsideRecordError extends Error {
  override readonly name = "SetAsideRecordError";

  constructor(
    readonly collection: BookList,
    readonly id: string,
  ) {
    super(
      `${collection} ${id} was written by a newer version and cannot be changed on this device`,
    );
  }
}

/**
 * A write of players' copies while the last pull could not read them: this device does not know
 * which games have newer copies it would replace.
 */
export class CopiesUnreadError extends Error {
  override readonly name = "CopiesUnreadError";

  constructor() {
    super("The players' copies could not be read at the last pull; none is written until they are");
  }
}

/** A restore while records are set aside: it could add records to a locked game. */
export class SetAsideRestoreError extends Error {
  override readonly name = "SetAsideRestoreError";

  constructor() {
    super("Records from a newer version are set aside; update before restoring a backup");
  }
}

/** The records set aside in a space's books on this device, as the last pull left them. */
export async function storedSetAside(db: AccountDatabase): Promise<readonly SetAsideRecord[]> {
  const entry = await db.meta.get("setAside");
  return entry?.key === "setAside" ? entry.records : [];
}

/** Refuses a write to any of these games where it is locked or unreadable. Call inside the write's transaction. */
export async function refuseBlocked(db: AccountDatabase, gameIds: Iterable<string>) {
  const records = await storedSetAside(db);
  if (records.length === 0) return;
  const blocked = blockedGames(records);
  for (const id of gameIds) if (blocked.has(id)) throw new LockedGameError(id);
}

/** Refuses a save or removal of a record whose own ID is set aside. Call inside the write's transaction. */
export async function refuseSetAsideRecord(db: AccountDatabase, collection: BookList, id: string) {
  const records = await storedSetAside(db);
  if (records.some((r) => r.collection === collection && r.id === id)) {
    throw new SetAsideRecordError(collection, id);
  }
}

/** IDs of a list's records set aside, whose older copies on the device a list leaves out. */
export async function setAsideIds(db: AccountDatabase, collection: BookList): Promise<Set<string>> {
  const records = await storedSetAside(db);
  return new Set(records.flatMap((r) => (r.collection === collection ? [r.id] : [])));
}

/** Whether the last pull could not read the players' copies. */
export async function copiesUnread(db: AccountDatabase): Promise<boolean> {
  return (await db.meta.get("copiesUnread")) !== undefined;
}

/** Refuses a write of players' copies while they were not read. Call inside the write's transaction. */
export async function refuseCopiesUnread(db: AccountDatabase) {
  if (await copiesUnread(db)) throw new CopiesUnreadError();
}

/** Refuses a restore while anything is set aside. */
export async function refuseRestore(db: AccountDatabase) {
  if ((await storedSetAside(db)).length > 0) throw new SetAsideRestoreError();
}

/** What is set aside in a space's books, read again as the pull changes it or a game is kept. */
export interface SetAsideReader {
  read(): Promise<SetAsideState>;
  watch(listener: (state: SetAsideState) => void): () => void;
}

export function setAsideReader(db: AccountDatabase): SetAsideReader {
  const read = async () => {
    const [records, unread] = await Promise.all([storedSetAside(db), copiesUnread(db)]);
    if (records.length === 0) return setAsideState(records, new Set(), unread);
    const held = await db.games.bulkGet(
      records.flatMap((r) => (r.collection === "games" ? [r.id] : [])),
    );
    const heldIds = new Set(held.flatMap((game) => (game ? [game.id] : [])));
    return setAsideState(records, heldIds, unread);
  };
  return {
    read,
    watch(listener) {
      const subscription = liveQuery(read).subscribe({ next: listener, error: () => undefined });
      return () => subscription.unsubscribe();
    },
  };
}

/**
 * What a set of books could not read, read once: an account's books on this device say, and a
 * guest's, or any without a reader, have nothing set aside.
 */
export async function setAsideOf(books: object): Promise<SetAsideState> {
  const reader = (books as { readonly setAside?: SetAsideReader }).setAside;
  return reader ? reader.read() : NOTHING_SET_ASIDE;
}
