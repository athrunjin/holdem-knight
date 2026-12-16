import {
  ForeignOrganizerError,
  type Game,
  type GameSummary,
  type InsuranceHand,
  type LedgerEvent,
  type LegacyGame,
  type OrganizerId,
  type Player,
  type PlayerGameView,
  type Repository,
  type RestoreResult,
  type SavedChargeRule,
  type SavedGameConfig,
  type SavedInsuranceRule,
  type SavedOddsTable,
  upgradeLegacyGame,
} from "@holdem-knight/core";
import Dexie, { type Table } from "dexie";

/**
 * The copies of one game's players, kept together under the game's ID as one record (ADR 0055):
 * a game's copies are only ever replaced or removed all at once. In order of their records' IDs.
 */
export interface GameViews {
  readonly id: string;
  readonly organizerId: OrganizerId;
  readonly views: readonly PlayerGameView[];
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A game's copies as one record. */
export function gameViews(
  organizerId: OrganizerId,
  gameId: string,
  views: readonly PlayerGameView[],
): GameViews {
  for (const view of views) {
    if (view.organizerId !== organizerId) {
      throw new ForeignOrganizerError(
        `Cannot write data belonging to another organizer: ${view.organizerId}`,
      );
    }
    if (view.gameId !== gameId) throw new Error(`A copy of ${view.gameId} is not of ${gameId}`);
  }
  return {
    id: gameId,
    organizerId,
    views: views.toSorted((a, b) => byId(a.playerId, b.playerId)),
  };
}

/** Copies of any games, as one record a game. */
export function groupViews(
  organizerId: OrganizerId,
  views: readonly PlayerGameView[],
): GameViews[] {
  const byGame = new Map<string, PlayerGameView[]>();
  for (const view of views) byGame.set(view.gameId, [...(byGame.get(view.gameId) ?? []), view]);
  return [...byGame]
    .map(([gameId, of]) => gameViews(organizerId, gameId, of))
    .sort((a, b) => byId(a.id, b.id));
}

export type GuestDatabase = Dexie & {
  games: Table<Game, string>;
  players: Table<Player, string>;
  ledgerEvents: Table<LedgerEvent, string>;
  insuranceRules: Table<SavedInsuranceRule, string>;
  insuranceHands: Table<InsuranceHand, string>;
  gameConfigs: Table<SavedGameConfig, string>;
  oddsTables: Table<SavedOddsTable, string>;
  chargeRules: Table<SavedChargeRule, string>;
  gameSummaries: Table<GameSummary, string>;
  playerViews: Table<GameViews, string>;
};

const STORES = {
  games: "id, [organizerId+createdAt]",
  players: "id, [organizerId+name]",
  ledgerEvents: "id, [gameId+occurredAt]",
};

/** The tables of a set of books as the guest's books had them in version 8. */
export const BOOK_STORES_8 = {
  ...STORES,
  insuranceRules: "id, [organizerId+createdAt]",
  insuranceHands: "id, [gameId+createdAt]",
  gameConfigs: "id, [organizerId+createdAt]",
  oddsTables: "id, [organizerId+createdAt]",
  chargeRules: "id, [organizerId+createdAt]",
  gameSummaries: "id, organizerId",
} as const;

/**
 * The tables of a set of books and their indexes, as the guest's books have them from version 9
 * on. An account's copy on the device has the same (ADR 0054), so one repository reads both.
 */
export const BOOK_STORES = {
  ...BOOK_STORES_8,
  playerViews: "id, organizerId",
} as const;

export function createGuestDatabase(name = "holdem-guest"): GuestDatabase {
  const db = new Dexie(name) as GuestDatabase;
  db.version(1).stores(STORES);
  // Blinds moved from money to chips (ADR 0011)
  db.version(2)
    .stores(STORES)
    .upgrade((tx) =>
      tx
        .table<LegacyGame | Game>("games")
        .toCollection()
        .modify((game, ref) => {
          if ("smallBlind" in game) ref.value = upgradeLegacyGame(game);
        }),
    );
  const insuranceRules = "id, [organizerId+createdAt]";
  db.version(3).stores({ ...STORES, insuranceRules });
  const insuranceHands = "id, [gameId+createdAt]";
  db.version(4).stores({ ...STORES, insuranceRules, insuranceHands });
  const gameConfigs = "id, [organizerId+createdAt]";
  db.version(5).stores({ ...STORES, insuranceRules, insuranceHands, gameConfigs });
  const oddsTables = "id, [organizerId+createdAt]";
  db.version(6).stores({ ...STORES, insuranceRules, insuranceHands, gameConfigs, oddsTables });
  const chargeRules = "id, [organizerId+createdAt]";
  db.version(7).stores({
    ...STORES,
    insuranceRules,
    insuranceHands,
    gameConfigs,
    oddsTables,
    chargeRules,
  });
  // The results of settled games, kept for reports (ADR 0049)
  db.version(8).stores(BOOK_STORES_8);
  // The copies of settled games their players read (ADR 0055)
  db.version(9).stores(BOOK_STORES);
  return db;
}

/**
 * Books kept in this browser's IndexedDB: the guest's, and the tables of an account's copy on the
 * device, which `createAccountRepository` writes through this and reads with it (ADR 0054).
 */
export function createDexieRepository(db: GuestDatabase, organizerId: OrganizerId): Repository {
  function assertOwned(entity: { readonly organizerId: OrganizerId }) {
    if (entity.organizerId !== organizerId) {
      throw new ForeignOrganizerError(
        `Cannot write data belonging to another organizer: ${entity.organizerId}`,
      );
    }
  }

  function onlyOwned<T extends { readonly organizerId: OrganizerId }>(entity: T | undefined) {
    return entity?.organizerId === organizerId ? entity : undefined;
  }

  /** Writes only records missing from the table and returns how many were added. */
  async function addMissing<T extends { readonly id: string }>(
    table: Table<T, string>,
    rows: readonly T[],
  ) {
    const existing = await table.bulkGet(rows.map(({ id }) => id));
    const missing = rows.filter((_, i) => existing[i] === undefined);
    await table.bulkAdd(missing);
    return missing.length;
  }

  /** The tables of a backup, read and written together */
  const backedUp = [
    db.games,
    db.players,
    db.ledgerEvents,
    db.insuranceRules,
    db.insuranceHands,
    db.gameConfigs,
    db.oddsTables,
    db.chargeRules,
  ];

  const ofOrganizer = [
    [organizerId, Dexie.minKey],
    [organizerId, Dexie.maxKey],
  ] as const;

  return {
    games: {
      list: () =>
        db.games
          .where("[organizerId+createdAt]")
          .between(...ofOrganizer)
          .reverse()
          .toArray(),
      get: (id) => db.games.get(id).then(onlyOwned),
      save: async (game) => {
        assertOwned(game);
        await db.games.put(game);
      },
    },
    players: {
      list: () =>
        db.players
          .where("[organizerId+name]")
          .between(...ofOrganizer)
          .toArray(),
      get: (id) => db.players.get(id).then(onlyOwned),
      save: async (player) => {
        assertOwned(player);
        await db.players.put(player);
      },
      ensure: async (player) => {
        assertOwned(player);
        return db.transaction("rw", db.players, async () => {
          const kept = await db.players.get(player.id);
          if (kept) {
            const owned = onlyOwned(kept);
            if (!owned) throw new ForeignOrganizerError(`Record ${player.id} is another's`);
            return owned;
          }
          await db.players.add(player);
          return player;
        });
      },
    },
    ledger: {
      listByGame: (gameId) =>
        db.ledgerEvents
          .where("[gameId+occurredAt]")
          .between([gameId, Dexie.minKey], [gameId, Dexie.maxKey])
          .filter((event) => event.organizerId === organizerId)
          .toArray(),
      listIds: async (gameId) => {
        // Read from the index alone, which does not say whose an event is: its game does
        const game = await db.games.get(gameId);
        if (game && !onlyOwned(game)) return [];
        return db.ledgerEvents
          .where("[gameId+occurredAt]")
          .between([gameId, Dexie.minKey], [gameId, Dexie.maxKey])
          .primaryKeys();
      },
      append: async (event) => {
        assertOwned(event);
        await db.ledgerEvents.add(event);
      },
      appendAll: async (events) => {
        events.forEach(assertOwned);
        await db.transaction("rw", db.ledgerEvents, () => db.ledgerEvents.bulkAdd([...events]));
      },
    },
    insuranceRules: {
      list: () =>
        db.insuranceRules
          .where("[organizerId+createdAt]")
          .between(...ofOrganizer)
          .toArray(),
      save: async (rule) => {
        assertOwned(rule);
        await db.insuranceRules.put(rule);
      },
      remove: async (id) => {
        const rule = onlyOwned(await db.insuranceRules.get(id));
        if (rule) await db.insuranceRules.delete(id);
      },
    },
    insuranceHands: {
      listByGame: async (gameId) => {
        const hands = await db.insuranceHands
          .where("[gameId+createdAt]")
          .between([gameId, Dexie.minKey], [gameId, Dexie.maxKey])
          .toArray();
        return hands.filter((hand) => hand.organizerId === organizerId);
      },
      save: async (hand) => {
        assertOwned(hand);
        await db.insuranceHands.put(hand);
      },
      remove: async (id) => {
        const hand = onlyOwned(await db.insuranceHands.get(id));
        if (hand) await db.insuranceHands.delete(id);
      },
    },
    gameConfigs: {
      list: () =>
        db.gameConfigs
          .where("[organizerId+createdAt]")
          .between(...ofOrganizer)
          .toArray(),
      save: async (config) => {
        assertOwned(config);
        await db.gameConfigs.put(config);
      },
      remove: async (id) => {
        const config = onlyOwned(await db.gameConfigs.get(id));
        if (config) await db.gameConfigs.delete(id);
      },
    },
    oddsTables: {
      list: () =>
        db.oddsTables
          .where("[organizerId+createdAt]")
          .between(...ofOrganizer)
          .toArray(),
      save: async (table) => {
        assertOwned(table);
        await db.oddsTables.put(table);
      },
      remove: async (id) => {
        const table = onlyOwned(await db.oddsTables.get(id));
        if (table) await db.oddsTables.delete(id);
      },
    },
    chargeRules: {
      list: () =>
        db.chargeRules
          .where("[organizerId+createdAt]")
          .between(...ofOrganizer)
          .toArray(),
      save: async (rule) => {
        assertOwned(rule);
        await db.chargeRules.put(rule);
      },
      remove: async (id) => {
        const rule = onlyOwned(await db.chargeRules.get(id));
        if (rule) await db.chargeRules.delete(id);
      },
    },
    gameSummaries: {
      list: () => db.gameSummaries.where("organizerId").equals(organizerId).toArray(),
      save: async (summary) => {
        assertOwned(summary);
        await db.gameSummaries.put(summary);
      },
      remove: async (gameId) => {
        const summary = onlyOwned(await db.gameSummaries.get(gameId));
        if (summary) await db.gameSummaries.delete(gameId);
      },
    },
    playerViews: {
      list: async () =>
        (await db.playerViews.where("organizerId").equals(organizerId).toArray()).flatMap(
          ({ views }) => views,
        ),
      replace: async (gameId, views) => {
        const record = gameViews(organizerId, gameId, views);
        await db.transaction("rw", db.playerViews, async () => {
          const kept = await db.playerViews.get(gameId);
          if (kept && kept.organizerId !== organizerId) {
            throw new ForeignOrganizerError(`The copies of ${gameId} are another's`);
          }
          // A game with no copies has no record, as the account keeps none for it
          if (record.views.length === 0) await db.playerViews.delete(gameId);
          else await db.playerViews.put(record);
        });
      },
      remove: async (gameId) => {
        const kept = onlyOwned(await db.playerViews.get(gameId));
        if (kept) await db.playerViews.delete(gameId);
      },
    },
    backup: {
      // In one transaction, so a pull or another tab's write is in it whole or not at all
      exportAll: () =>
        db.transaction("r", backedUp, async () => ({
          games: await db.games
            .where("[organizerId+createdAt]")
            .between(...ofOrganizer)
            .toArray(),
          players: await db.players
            .where("[organizerId+name]")
            .between(...ofOrganizer)
            .toArray(),
          ledgerEvents: await db.ledgerEvents
            .filter((e) => e.organizerId === organizerId)
            .toArray(),
          insuranceRules: await db.insuranceRules
            .where("[organizerId+createdAt]")
            .between(...ofOrganizer)
            .toArray(),
          insuranceHands: await db.insuranceHands
            .filter((hand) => hand.organizerId === organizerId)
            .toArray(),
          gameConfigs: await db.gameConfigs
            .where("[organizerId+createdAt]")
            .between(...ofOrganizer)
            .toArray(),
          oddsTables: await db.oddsTables
            .where("[organizerId+createdAt]")
            .between(...ofOrganizer)
            .toArray(),
          chargeRules: await db.chargeRules
            .where("[organizerId+createdAt]")
            .between(...ofOrganizer)
            .toArray(),
        })),
      restore: async ({
        games,
        players,
        ledgerEvents,
        insuranceRules,
        insuranceHands,
        gameConfigs,
        oddsTables,
        chargeRules,
      }): Promise<RestoreResult> => {
        const rows = [
          ...games,
          ...players,
          ...ledgerEvents,
          ...insuranceRules,
          ...insuranceHands,
          ...gameConfigs,
          ...oddsTables,
          ...chargeRules,
        ];
        rows.forEach(assertOwned);
        const total = rows.length;
        const added = await db.transaction(
          "rw",
          backedUp,
          async () =>
            (await addMissing(db.games, games)) +
            (await addMissing(db.players, players)) +
            (await addMissing(db.ledgerEvents, ledgerEvents)) +
            (await addMissing(db.insuranceRules, insuranceRules)) +
            (await addMissing(db.insuranceHands, insuranceHands)) +
            (await addMissing(db.gameConfigs, gameConfigs)) +
            (await addMissing(db.oddsTables, oddsTables)) +
            (await addMissing(db.chargeRules, chargeRules)),
        );
        return { added, skipped: total - added };
      },
    },
  };
}
