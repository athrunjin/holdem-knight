import {
  type BackupData,
  ForeignOrganizerError,
  type GameSummary,
  type LedgerEvent,
  type LedgerRepository,
  type OrganizerId,
  type PlayerGameView,
  type Repository,
  type RestoreResult,
} from "@holdem-knight/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

import type { BookList } from "./account-database";
import { gameSummarySchema, playerGameViewSchema, recordSchemas } from "./backup";
import { gameViews } from "./dexie-repository";
import type { SetAsideRecord } from "./set-aside";

/** The app's lists of records, by the names a backup has for them. */
type Collection = keyof typeof recordSchemas;
type RecordOf<C extends Collection> = BackupData[C][number];

/** The table each list is kept in. Everything saved under a name shares one (ADR 0044). */
const TABLES = {
  games: "games",
  players: "players",
  ledgerEvents: "ledger_events",
  insuranceHands: "insurance_hands",
  insuranceRules: "saved_configs",
  gameConfigs: "saved_configs",
  oddsTables: "saved_configs",
  chargeRules: "saved_configs",
} as const satisfies Record<Collection, string>;

const COLLECTIONS = Object.keys(TABLES) as Collection[];

/** The API returns at most this many rows a request, so longer lists are read in pages. */
const PAGE = 1000;

/** Tables with a column for the game a row belongs to. */
const WITH_GAME = new Set<string>(["ledger_events", "insurance_hands"]);

/** A string, or nothing: all a row that did not fit its schema is trusted for. */
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/** What can be said of a row that did not fit its schema: its list, its ID and its game. */
function setAsideOf(
  collection: BookList,
  row: { readonly id?: unknown; readonly game_id?: unknown; readonly data?: unknown },
): SetAsideRecord {
  const data =
    typeof row.data === "object" && row.data !== null ? (row.data as Record<string, unknown>) : {};
  const id = text(row.id) ?? text(data.id) ?? "";
  const gameId = text(row.game_id) ?? text(data.gameId);
  return { collection, id, ...(gameId !== undefined && { gameId }) };
}

/** Records read from the account, and those that could not be read and were set aside. */
export interface Read<T> {
  readonly records: T[];
  readonly setAside: SetAsideRecord[];
}

export class StorageError extends Error {
  override readonly name = "StorageError";

  constructor(
    message: string,
    /**
     * The HTTP status the API answered with: 0 when no answer came (no connection, or given up
     * after the timeout). Missing where the record was refused here, before anything was sent.
     */
    readonly status?: number,
  ) {
    super(message);
  }
}

/** The account's repository, with what sending from the device needs besides (ADR 0054). */
export interface SupabaseRepository extends Repository {
  /**
   * The whole space as a pull reads it (ADR 0061): every record that fits its schema, and the
   * rows that do not, set aside rather than failing the read. A list that cannot be read at all,
   * for want of a connection or an answer, still fails it.
   */
  readonly readable: {
    books(): Promise<{ readonly books: BackupData; readonly setAside: SetAsideRecord[] }>;
    summaries(): Promise<Read<GameSummary>>;
    views(): Promise<Read<PlayerGameView>>;
  };
  readonly ledger: LedgerRepository & {
    /**
     * Adds the events the ledger lacks and leaves those it has, all or none: an event sent again
     * after its answer was lost is the same event, as an event is never changed (ADR 0005).
     */
    appendMissing(events: readonly LedgerEvent[]): Promise<void>;
  };
}

/**
 * Account mode repository: the books of one host space in Supabase (ADR 0040). Each record is kept
 * as the document the app has, checked with the backup's schemas on the way in and on the way out,
 * under its space and its ID (ADR 0044). Row-level security holds the space apart from the others;
 * the checks here only say so earlier and more clearly.
 */
export function createSupabaseRepository(
  client: SupabaseClient,
  organizerId: OrganizerId,
  {
    onSetAside = () => {},
  }: {
    /** Told of the rows a plain list or get left out, as they could not be read */
    onSetAside?: (records: readonly SetAsideRecord[]) => void;
  } = {},
): SupabaseRepository {
  function assertOwned(entity: { readonly organizerId: OrganizerId }) {
    if (entity.organizerId !== organizerId) {
      throw new ForeignOrganizerError(
        `Cannot write data belonging to another organizer: ${entity.organizerId}`,
      );
    }
  }

  /** A record as its list's schema allows it, or an error naming what does not fit. */
  function checked<C extends Collection>(collection: C, record: unknown): RecordOf<C> {
    const parsed = (recordSchemas[collection] as z.ZodType).safeParse(record);
    if (!parsed.success) {
      throw new StorageError(`A record of ${collection} is not valid: ${parsed.error.message}`);
    }
    return parsed.data as RecordOf<C>;
  }

  /** The row a record is kept as. */
  function row<C extends Collection>(collection: C, record: RecordOf<C>) {
    assertOwned(record);
    const data = checked(collection, record);
    return {
      organizer_id: organizerId,
      id: record.id,
      data,
      ...(TABLES[collection] === "saved_configs" && { collection }),
    };
  }

  /** This space's rows of a list, with whatever else narrows them. */
  function rows(collection: Collection) {
    const table = TABLES[collection];
    const columns = WITH_GAME.has(table) ? "id, game_id, data" : "id, data";
    const query = client.from(table).select(columns).eq("organizer_id", organizerId);
    return table === "saved_configs" ? query.eq("collection", collection) : query;
  }

  type Query = ReturnType<typeof rows>;
  type Row = { readonly id?: unknown; readonly game_id?: unknown; readonly data?: unknown };

  /** A row's record where it fits the list's schema, or undefined where it is set aside. */
  function parsed<C extends Collection>(collection: C, row: Row): RecordOf<C> | undefined {
    const result = (recordSchemas[collection] as z.ZodType).safeParse(row.data);
    return result.success ? (result.data as RecordOf<C>) : undefined;
  }

  /**
   * Every record a query matches, in its order, read a page at a time. A row that does not fit
   * is set aside, never thrown (ADR 0061).
   */
  async function readAll<C extends Collection>(
    collection: C,
    refine: (query: Query) => Query,
  ): Promise<Read<RecordOf<C>>> {
    const records: RecordOf<C>[] = [];
    const setAside: SetAsideRecord[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await refine(rows(collection)).range(from, from + PAGE - 1);
      if (error) throw new StorageError(error.message, status);
      for (const row of data as unknown as Row[]) {
        const record = parsed(collection, row);
        if (record) records.push(record);
        else setAside.push(setAsideOf(collection, row));
      }
      if (data.length < PAGE) return { records, setAside };
    }
  }

  /** The records alone, with any set aside told and left out. */
  async function all<C extends Collection>(
    collection: C,
    refine: (query: Query) => Query,
  ): Promise<RecordOf<C>[]> {
    const { records, setAside } = await readAll(collection, refine);
    if (setAside.length > 0) onSetAside(setAside);
    return records;
  }

  /** One record as read: missing, set aside (and told), or the record. */
  async function readOne<C extends Collection>(
    collection: C,
    id: string,
  ): Promise<{ record: RecordOf<C> } | "set-aside" | undefined> {
    const { data, error, status } = await rows(collection).eq("id", id).maybeSingle();
    if (error) throw new StorageError(error.message, status);
    if (!data) return undefined;
    const row = data as unknown as Row;
    const record = parsed(collection, row);
    if (record) return { record };
    onSetAside([setAsideOf(collection, row)]);
    return "set-aside";
  }

  /** One record, or nothing where it is missing or set aside, which is told. */
  async function one<C extends Collection>(
    collection: C,
    id: string,
  ): Promise<RecordOf<C> | undefined> {
    const read = await readOne(collection, id);
    return typeof read === "object" ? read.record : undefined;
  }

  /** Adds the record, or replaces the one kept under its ID. */
  async function save<C extends Collection>(collection: C, record: RecordOf<C>) {
    const conflict =
      TABLES[collection] === "saved_configs" ? "organizer_id,collection,id" : "organizer_id,id";
    const { error, status } = await client
      .from(TABLES[collection])
      .upsert(row(collection, record), { onConflict: conflict });
    if (error) throw new StorageError(error.message, status);
  }

  /** Adds records that must all be new: one already there fails the lot. */
  async function add<C extends Collection>(collection: C, records: readonly RecordOf<C>[]) {
    if (records.length === 0) return;
    const { error, status } = await client
      .from(TABLES[collection])
      .insert(records.map((record) => row(collection, record)));
    if (error) throw new StorageError(error.message, status);
  }

  /**
   * Adds the records missing and leaves the ones there as they are, all or none. The insert asks
   * for no update on a conflict, so it needs no right to change a row: the ledger has none.
   */
  async function addMissing<C extends Collection>(collection: C, records: readonly RecordOf<C>[]) {
    if (records.length === 0) return;
    const { error, status } = await client.from(TABLES[collection]).upsert(
      records.map((record) => row(collection, record)),
      { onConflict: "organizer_id,id", ignoreDuplicates: true },
    );
    if (error) throw new StorageError(error.message, status);
  }

  async function remove(collection: Collection, id: string) {
    let query = client
      .from(TABLES[collection])
      .delete()
      .eq("organizer_id", organizerId)
      .eq("id", id);
    if (TABLES[collection] === "saved_configs") query = query.eq("collection", collection);
    const { error, status } = await query;
    if (error) throw new StorageError(error.message, status);
  }

  /** A summary as its schema allows it. It is kept apart from the lists, as no backup has it. */
  function checkedSummary(record: unknown): GameSummary {
    const parsed = gameSummarySchema.safeParse(record);
    if (!parsed.success) {
      throw new StorageError(`A game summary is not valid: ${parsed.error.message}`);
    }
    return parsed.data as GameSummary;
  }

  /** Every summary of the space; one that does not fit is set aside, under its game's ID. */
  async function readSummaries(): Promise<Read<GameSummary>> {
    const records: GameSummary[] = [];
    const setAside: SetAsideRecord[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await client
        .from("game_summaries")
        .select("id, data")
        .eq("organizer_id", organizerId)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new StorageError(error.message, status);
      for (const row of data as Row[]) {
        const result = gameSummarySchema.safeParse(row.data);
        if (result.success) records.push(result.data as GameSummary);
        else setAside.push(setAsideOf("gameSummaries", row));
      }
      if (data.length < PAGE) return { records, setAside };
    }
  }

  const gameSummaries: Repository["gameSummaries"] = {
    list: async () => {
      const { records, setAside } = await readSummaries();
      if (setAside.length > 0) onSetAside(setAside);
      return records;
    },
    save: async (summary) => {
      assertOwned(summary);
      const { error, status } = await client
        .from("game_summaries")
        .upsert(
          { organizer_id: organizerId, id: summary.id, data: checkedSummary(summary) },
          { onConflict: "organizer_id,id" },
        );
      if (error) throw new StorageError(error.message, status);
    },
    remove: async (gameId) => {
      const { error, status } = await client
        .from("game_summaries")
        .delete()
        .eq("organizer_id", organizerId)
        .eq("id", gameId);
      if (error) throw new StorageError(error.message, status);
    },
  };

  /** A player's copy of a game as its schema allows it. Like a summary, no backup has it. */
  function checkedView(record: unknown): PlayerGameView {
    const parsed = playerGameViewSchema.safeParse(record);
    if (!parsed.success) {
      throw new StorageError(`A player's game view is not valid: ${parsed.error.message}`);
    }
    return parsed.data as PlayerGameView;
  }

  const views = () => client.from("player_game_views");

  async function removeViews(gameId: string) {
    const { error, status } = await views()
      .delete()
      .eq("organizer_id", organizerId)
      .eq("game_id", gameId);
    if (error) throw new StorageError(error.message, status);
  }

  /**
   * Every players' copy of the space; one that does not fit is set aside under its game's ID, once
   * for the game, as a game's copies are one record on the device.
   */
  async function readViews(): Promise<Read<PlayerGameView>> {
    const records: PlayerGameView[] = [];
    const aside = new Map<string, SetAsideRecord>();
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await views()
        .select("game_id, data")
        .eq("organizer_id", organizerId)
        .order("game_id")
        .order("player_id")
        .range(from, from + PAGE - 1);
      if (error) throw new StorageError(error.message, status);
      for (const row of data as Row[]) {
        const result = playerGameViewSchema.safeParse(row.data);
        if (result.success) records.push(result.data as PlayerGameView);
        else {
          // The game's ID as the other readers take it: the column, else the document's
          const { gameId } = setAsideOf("playerViews", { game_id: row.game_id, data: row.data });
          const id = gameId ?? "";
          aside.set(id, { collection: "playerViews", id, ...(gameId !== undefined && { gameId }) });
        }
      }
      if (data.length < PAGE) return { records, setAside: [...aside.values()] };
    }
  }

  const playerViews: Repository["playerViews"] = {
    list: async () => {
      const { records, setAside } = await readViews();
      if (setAside.length > 0) onSetAside(setAside);
      return records;
    },
    /**
     * Writes the copies, then deletes the game's others. Each step can be made again with the same
     * result, so a replace that stops halfway is put right by making it again.
     */
    replace: async (gameId, given) => {
      const { views: copies } = gameViews(organizerId, gameId, given.map(checkedView));
      if (copies.length === 0) return removeViews(gameId);
      const written = await views().upsert(
        copies.map((view) => ({
          organizer_id: organizerId,
          game_id: gameId,
          player_id: view.playerId,
          data: view,
        })),
        { onConflict: "organizer_id,game_id,player_id" },
      );
      if (written.error) throw new StorageError(written.error.message, written.status);
      const kept = await views()
        .select("player_id")
        .eq("organizer_id", organizerId)
        .eq("game_id", gameId);
      if (kept.error) throw new StorageError(kept.error.message, kept.status);
      const wanted = new Set(copies.map(({ playerId }) => playerId));
      const stale = kept.data
        .map(({ player_id }) => player_id as string)
        .filter((id) => !wanted.has(id));
      if (stale.length === 0) return;
      const { error, status } = await views()
        .delete()
        .eq("organizer_id", organizerId)
        .eq("game_id", gameId)
        .in("player_id", stale);
      if (error) throw new StorageError(error.message, status);
    },
    remove: removeViews,
  };

  // Ties go by ID, as the device's own storage orders them, so both read a list the same way
  const oldestFirst = (query: Query) => query.order("created_at").order("id");
  const byTime = (query: Query) => query.order("occurred_at").order("id");

  /** A list of things saved under a name: oldest first, saved by ID, and deleted. */
  const saved = <C extends "insuranceRules" | "gameConfigs" | "oddsTables" | "chargeRules">(
    collection: C,
  ) => ({
    list: () => all(collection, oldestFirst),
    save: (record: RecordOf<C>) => save(collection, record),
    remove: (id: string) => remove(collection, id),
  });

  return {
    games: {
      list: () =>
        all("games", (query) => query.order("created_at", { ascending: false }).order("id")),
      get: (id) => one("games", id),
      save: (game) => save("games", game),
    },
    players: {
      list: () => all("players", (query) => query.order("name").order("id")),
      get: (id) => one("players", id),
      save: (player) => save("players", player),
      ensure: async (player) => {
        // Never replaces the record there. Two devices making it at once keep one: the one that
        // loses may trip the record's other key, its link to the owner, and reads the one kept
        const { error, status } = await client.from(TABLES.players).upsert(row("players", player), {
          onConflict: "organizer_id,id",
          ignoreDuplicates: true,
        });
        const kept = await readOne("players", player.id);
        if (typeof kept === "object") return kept.record;
        // Kept, in a form this version cannot read (ADR 0061): it is there, so this is done, and
        // not a failure to send again. What was asked for is all this version can return
        if (kept === "set-aside") return player;
        throw new StorageError(error?.message ?? `Record ${player.id} was not kept`, status);
      },
    },
    ledger: {
      listByGame: (gameId) => all("ledgerEvents", (query) => byTime(query.eq("game_id", gameId))),
      // From the events read whole, so that one set aside is in neither list
      listIds: async (gameId) =>
        (await all("ledgerEvents", (query) => byTime(query.eq("game_id", gameId)))).map(
          ({ id }) => id,
        ),
      append: (event) => add("ledgerEvents", [event]),
      appendAll: (events) => add("ledgerEvents", events),
      appendMissing: (events) => addMissing("ledgerEvents", events),
    },
    insuranceRules: saved("insuranceRules"),
    insuranceHands: {
      listByGame: (gameId) =>
        all("insuranceHands", (query) => oldestFirst(query.eq("game_id", gameId))),
      save: (hand) => save("insuranceHands", hand),
      remove: (id) => remove("insuranceHands", id),
    },
    gameConfigs: saved("gameConfigs"),
    oddsTables: saved("oddsTables"),
    chargeRules: saved("chargeRules"),
    gameSummaries,
    playerViews,
    readable: {
      books: async () => {
        const lists = await Promise.all(
          COLLECTIONS.map(
            async (collection) =>
              [collection, await readAll(collection, (query) => query.order("id"))] as const,
          ),
        );
        return {
          books: Object.fromEntries(
            lists.map(([collection, read]) => [collection, read.records]),
          ) as unknown as BackupData,
          setAside: lists.flatMap(([, read]) => read.setAside),
        };
      },
      summaries: readSummaries,
      views: readViews,
    },
    backup: {
      exportAll: async () => {
        const lists = await Promise.all(
          COLLECTIONS.map(async (collection) => [
            collection,
            await all(collection, (query) => query.order("id")),
          ]),
        );
        return Object.fromEntries(lists) as BackupData;
      },
      restore: async (data): Promise<RestoreResult> => {
        // Checked here first, so a backup that is not this space's writes nothing at all
        const books = Object.fromEntries(
          COLLECTIONS.map((collection) => [
            collection,
            data[collection].map((record) => row(collection, record).data),
          ]),
        );
        const {
          data: result,
          error,
          status,
        } = await client
          .rpc("restore_books", { space: organizerId, books })
          .single<RestoreResult>();
        if (error) throw new StorageError(error.message, status);
        return { added: result.added, skipped: result.skipped };
      },
    },
  };
}
