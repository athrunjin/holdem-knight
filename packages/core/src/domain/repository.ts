/**
 * Repository interfaces. UI and business logic depend on these, not on specific storage (ADR 0005).
 *
 * One repository instance is bound to one organizer: reads return only that organizer's data,
 * and writing another organizer's data throws `ForeignOrganizerError`.
 */
import type {
  Game,
  GameSummary,
  InsuranceHand,
  LedgerEvent,
  OrganizerId,
  Player,
  PlayerGameView,
  SavedChargeRule,
  SavedGameConfig,
  SavedInsuranceRule,
  SavedOddsTable,
} from "./types";

export class ForeignOrganizerError extends Error {
  override readonly name = "ForeignOrganizerError";
}

export interface GameRepository {
  /** Newest games first. */
  list(): Promise<Game[]>;
  get(id: string): Promise<Game | undefined>;
  save(game: Game): Promise<void>;
}

export interface PlayerRepository {
  /** Sorted by name. */
  list(): Promise<Player[]>;
  get(id: string): Promise<Player | undefined>;
  save(player: Player): Promise<void>;
  /**
   * Saves the record only if none with its ID is there, and returns the one kept: the record
   * already there, as it is, or this one. Two calls at once keep one record.
   */
  ensure(player: Player): Promise<Player>;
}

export interface InsuranceRuleRepository {
  /** Oldest first. */
  list(): Promise<SavedInsuranceRule[]>;
  save(rule: SavedInsuranceRule): Promise<void>;
  /** Games keep their own copy of the rule, so deleting one changes no game. */
  remove(id: string): Promise<void>;
}

export interface GameConfigRepository {
  /** Oldest first. */
  list(): Promise<SavedGameConfig[]>;
  save(config: SavedGameConfig): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface OddsTableRepository {
  /** Oldest first. */
  list(): Promise<SavedOddsTable[]>;
  save(table: SavedOddsTable): Promise<void>;
  /** Rules keep their own copy of the odds, so deleting one changes no game or rule. */
  remove(id: string): Promise<void>;
}

export interface ChargeRuleRepository {
  /** Oldest first, both kinds together. */
  list(): Promise<SavedChargeRule[]>;
  save(rule: SavedChargeRule): Promise<void>;
  /** Games keep their own copy of the rule, so deleting one changes no game. */
  remove(id: string): Promise<void>;
}

/** Hands are drafts until finished, so unlike the ledger they can be changed and discarded. */
export interface InsuranceHandRepository {
  /** Oldest first. */
  listByGame(gameId: string): Promise<InsuranceHand[]>;
  save(hand: InsuranceHand): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The ledger is append-only: there is deliberately no update or delete, and undoing means appending a reversal event. */
export interface LedgerRepository {
  /** Sorted by time of occurrence. */
  listByGame(gameId: string): Promise<LedgerEvent[]>;
  /**
   * The IDs of the same events, in no particular order. Events never change, so these tell whether
   * a ledger is still the one a summary was made from, for less than reading it (ADR 0049).
   */
  listIds(gameId: string): Promise<string[]>;
  /** Fails if the event ID exists, so existing records are never overwritten. */
  append(event: LedgerEvent): Promise<void>;
  /** Appends several events at once: all are written or none are. */
  appendAll(events: readonly LedgerEvent[]): Promise<void>;
}

/**
 * The results of settled games, for reports. They are worked out from the games and their ledgers,
 * so a backup leaves them out and they are made again where they are missing (ADR 0049).
 */
export interface GameSummaryRepository {
  /** In no particular order. */
  list(): Promise<GameSummary[]>;
  /** Adds the summary, or replaces the one its game has. */
  save(summary: GameSummary): Promise<void>;
  remove(gameId: string): Promise<void>;
}

/**
 * The copies of settled games that their players read, one for each player in a game (ADR 0055).
 * They are cut from the summaries, so like those a backup leaves them out, and they are made
 * again where they are missing or out of date.
 */
export interface PlayerViewRepository {
  /** In no particular order. */
  list(): Promise<PlayerGameView[]>;
  /**
   * Makes these the game's copies, in place of all it had. Each has to be of this game, and of
   * this organizer. None at all removes them.
   */
  replace(gameId: string, views: readonly PlayerGameView[]): Promise<void>;
  remove(gameId: string): Promise<void>;
}

/** All of this organizer's data. */
export interface BackupData {
  readonly games: readonly Game[];
  readonly players: readonly Player[];
  readonly ledgerEvents: readonly LedgerEvent[];
  readonly insuranceRules: readonly SavedInsuranceRule[];
  readonly insuranceHands: readonly InsuranceHand[];
  readonly gameConfigs: readonly SavedGameConfig[];
  readonly oddsTables: readonly SavedOddsTable[];
  readonly chargeRules: readonly SavedChargeRule[];
}

/**
 * A backup as another organizer's own: every record carries their ID, and nothing else changes.
 * Records keep their IDs, so bringing the same backup in twice adds nothing the second time. What
 * guest data goes through on its way into an account (ADR 0040).
 */
export function backupForOrganizer(data: BackupData, organizerId: OrganizerId): BackupData {
  const own = <T extends { readonly organizerId: OrganizerId }>(records: readonly T[]): T[] =>
    records.map((record) => ({ ...record, organizerId }));
  return {
    games: own(data.games),
    players: own(data.players),
    ledgerEvents: own(data.ledgerEvents),
    insuranceRules: own(data.insuranceRules),
    insuranceHands: own(data.insuranceHands),
    gameConfigs: own(data.gameConfigs),
    oddsTables: own(data.oddsTables),
    chargeRules: own(data.chargeRules),
  };
}

export interface RestoreResult {
  /** Number of records added. */
  readonly added: number;
  /** Number of records skipped because their ID exists. */
  readonly skipped: number;
}

export interface BackupRepository {
  exportAll(): Promise<BackupData>;
  /** Merging restore: only adds records, leaving existing IDs as they are. All are written or none are. */
  restore(data: BackupData): Promise<RestoreResult>;
}

export interface Repository {
  readonly games: GameRepository;
  readonly players: PlayerRepository;
  readonly ledger: LedgerRepository;
  readonly insuranceRules: InsuranceRuleRepository;
  readonly insuranceHands: InsuranceHandRepository;
  readonly gameConfigs: GameConfigRepository;
  readonly oddsTables: OddsTableRepository;
  readonly chargeRules: ChargeRuleRepository;
  readonly gameSummaries: GameSummaryRepository;
  readonly playerViews: PlayerViewRepository;
  readonly backup: BackupRepository;
}
