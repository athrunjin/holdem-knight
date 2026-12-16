/**
 * A game settled in one place: the settlement page shows what `settleBooks` works out, and a
 * settled game's summary keeps it for reports, so the two never differ (ADR 0049).
 */
import {
  applyCharges,
  type Charge,
  type ChargeClock,
  chargeStatuses,
  chargesFrom,
  type PlayerChargeStatus,
} from "../charges";
import {
  type Game,
  type GameSummary,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  RAKE_PLAYER_ID,
  type SummaryPlayer,
  type Timestamp,
  type Transfer,
} from "../domain";
import { timerElapsedMs } from "../game";
import { type PlayerLedger, summarizeByPlayer } from "../ledger";
import { type Cents, cents, sum, ZERO } from "../money";
import {
  attributeInsurance,
  attributeRake,
  badDebtAt,
  chipDifference,
  isBadDebt,
  isTransferDone,
  ORGANIZER_COLLECTOR,
  type PlayerNet,
  planTransfers,
  type SettlementOutcome,
  settlementOutcome,
  transferCollector,
  transferDoneAt,
} from "../settlement";

export interface SettledBooks {
  readonly ledger: readonly PlayerLedger[];
  /** Each charged player's time at the table and what it comes to. Empty with no charges. */
  readonly statuses: readonly PlayerChargeStatus[];
  /** Table fees and wages, the waived ones among them and marked. */
  readonly charges: readonly Charge[];
  /** Each seat's result from the chips alone, before a difference is handled. */
  readonly chipNets: readonly PlayerNet[];
  /** The results once the difference is handled the game's way, with every seat still its own. */
  readonly outcome: SettlementOutcome;
  /** Who takes the insurance result, or `INSURANCE_PLAYER_ID` where it stays on its own row. */
  readonly insuranceOwnerId: string;
  /** Who the charges go to. */
  readonly chargeRecipientId: string;
  /** What everyone receives or pays in the end: insurance, rake and charges with whoever takes them. */
  readonly nets: readonly PlayerNet[];
  /** Who collects, or `undefined` for the plan with the fewest transfers. */
  readonly collectorId: string | undefined;
  readonly transfers: readonly Transfer[];
}

/** One person's result in a list, 0 for someone not in it. */
export function netOf(list: readonly PlayerNet[], playerId: string): Cents {
  return list.find((p) => p.playerId === playerId)?.net ?? ZERO;
}

/**
 * Settles a game from its ledger: the chips in cash, the difference handled as the game says, the
 * insurance and the rake with whoever takes them, the charges, and the transfers of its plan.
 */
export function settleBooks(
  game: Game,
  events: readonly LedgerEvent[],
  clock: ChargeClock,
): SettledBooks {
  const ledger = summarizeByPlayer(events);
  // Table fees and wages come last, in cash, so they never touch the chip results
  const statuses = game.tableFee || game.wage ? chargeStatuses(game, events, clock) : [];
  const charges = chargesFrom(game, statuses);
  const outcome = settlementOutcome(ledger, game.chipRatio, game.imbalanceHandling, {
    insuranceInSplit: game.insuranceInSplit === true,
    rakeInSplit: game.rakeInSplit === true,
  });
  const chipNets = settlementOutcome(ledger, game.chipRatio, undefined).nets;
  const insured = attributeInsurance(outcome.nets, game.insuranceOwner);
  // The rake is always the organizer's, as a share of the results like insurance
  const charged = applyCharges(attributeRake(insured.nets), charges);
  return {
    ledger,
    statuses,
    charges,
    chipNets,
    outcome,
    insuranceOwnerId: insured.ownerId,
    chargeRecipientId: charged.recipientId,
    nets: charged.nets,
    collectorId: transferCollector(game, charged.nets),
    transfers: planTransfers(game, charged.nets),
  };
}

/**
 * Raised when the way summaries are worked out or kept changes, so the ones kept are made again.
 * 2: an account's summaries had been kept without when a transfer was made and its bad debt.
 * 3: a split difference could move a player past 0 (ADR 0064).
 * 4: a table fee with no minimum was charged though the clock never started (ADR 0023).
 * 5: the basis said nothing of the ledger, nor of when a transfer was marked.
 * 6: an exact half cent could round down (ADR 0004).
 * 7: with a device whose time was behind, time at the table was counted twice or cut short (ADR 0023).
 */
const SUMMARY_VERSION = 7;

/**
 * Tells one ledger from another by its events' IDs, in any order: how many there are, and a 32-bit
 * FNV-1a hash of them. Events are never changed, so the same IDs are the same ledger (ADR 0005).
 */
function ledgerMark(eventIds: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const id of eventIds.toSorted()) {
    for (let i = 0; i < id.length; i++) {
      hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
    }
    // Between two IDs, so that no two lists of them run together the same way
    hash = Math.imul(hash ^ 0xffff, 0x01000193);
  }
  return `${eventIds.length}:${(hash >>> 0).toString(16)}`;
}

/**
 * What a settled game's summary depends on: when it was settled, its transfer plan, the transfers
 * marked and when, and its ledger, which a backup brought in or another device can still add to
 * (ADR 0049). Anything else can only change once the results are opened again, which clears the time.
 */
export function summaryBasis(
  game: Pick<Game, "settledAt" | "collectorId" | "doneTransfers" | "badTransfers">,
  eventIds: readonly string[],
): string {
  const mark = ({ from, to, amount }: Transfer, at: Timestamp | undefined) =>
    `${from}>${to}:${amount}${at === undefined ? "" : `@${at}`}`;
  const done = (game.doneTransfers ?? []).map((t) => mark(t, t.doneAt)).toSorted();
  const bad = (game.badTransfers ?? []).map((t) => mark(t, t.badAt)).toSorted();
  return JSON.stringify([
    SUMMARY_VERSION,
    game.settledAt ?? null,
    game.collectorId ?? null,
    done,
    bad,
    ledgerMark(eventIds),
  ]);
}

/** Whether a game's kept summary still says what the game and its ledger do. */
export function isSummaryCurrent(
  game: Game,
  summary: GameSummary | undefined,
  eventIds: readonly string[],
): boolean {
  return summary !== undefined && summary.basis === summaryBasis(game, eventIds);
}

/** What keeps a game's books from giving a result. */
export type SettlementHurdle =
  | { readonly kind: "seated"; readonly playerIds: readonly string[] }
  /** Chips over (above 0) or short, with no way chosen to handle them */
  | { readonly kind: "difference"; readonly chips: number };

/**
 * What keeps a game's books, as they stand, from giving a result: players still at the table, or a
 * chip difference nobody has chosen how to handle. A settled game had neither when it was
 * confirmed, and can have one again when its ledger is added to.
 */
export function settlementHurdle(
  game: Pick<Game, "imbalanceHandling">,
  ledger: readonly PlayerLedger[],
): SettlementHurdle | undefined {
  const playerIds = ledger
    .filter((p) => p.seated && p.playerId !== INSURANCE_PLAYER_ID)
    .map((p) => p.playerId);
  if (playerIds.length > 0) return { kind: "seated", playerIds };
  const chips = chipDifference(ledger);
  return chips !== 0 && !game.imbalanceHandling ? { kind: "difference", chips } : undefined;
}

/** The transfers of a summary, each with its mark as the game has it. */
function withMarks(game: Game, transfers: readonly Transfer[]): GameSummary["transfers"] {
  return transfers.map(({ from, to, amount }) => {
    const transfer = { from, to, amount };
    const doneAt = transferDoneAt(game, transfer);
    const badAt = badDebtAt(game, transfer);
    return {
      ...transfer,
      done: isTransferDone(game, transfer),
      ...(doneAt !== undefined && { doneAt }),
      ...(isBadDebt(game, transfer) && { bad: true as const }),
      ...(badAt !== undefined && { badAt }),
    };
  });
}

/**
 * The summary a settled game keeps while its books give no result (`settlementHurdle`): the one
 * last confirmed, every figure as it was, with the marks its transfers have now. It keeps its
 * basis too, so it is looked at again until the books give a result or the results are opened.
 */
export function standingSummary(game: Game, summary: GameSummary): GameSummary {
  return { ...summary, transfers: withMarks(game, summary.transfers) };
}

export interface SummaryContext {
  /** Open sessions end at `now`: the time the game was settled. */
  readonly clock: ChargeClock;
  /** The day the game started where it was played, as `2026-11-21`. */
  readonly day: string;
}

/** The summary of a settled game. The time it was settled is the clock's for a game without one. */
export function gameSummary(
  game: Game,
  events: readonly LedgerEvent[],
  { clock, day }: SummaryContext,
): GameSummary {
  const books = settleBooks(game, events, clock);
  const { ledger, charges, chipNets, outcome, insuranceOwnerId, transfers, collectorId } = books;
  const settledAt = game.settledAt ?? clock.now;
  const covering = game.imbalanceHandling === "organizer";
  const due = charges.filter((c) => !c.waived);
  const paid = (kind: Charge["kind"], playerId?: string) =>
    sum(
      due
        .filter((c) => c.kind === kind && (playerId === undefined || c.playerId === playerId))
        .map((c) => c.amount),
    );
  const insuranceNet = netOf(outcome.nets, INSURANCE_PLAYER_ID);
  const receives = books.chargeRecipientId === ORGANIZER_COLLECTOR;

  const players = ledger
    .filter((p) => p.playerId !== INSURANCE_PLAYER_ID && p.playerId !== RAKE_PLAYER_ID)
    .map((p): SummaryPlayer => {
      const { playerId, boughtChips, cashedOutChips } = p;
      const host = playerId === ORGANIZER_COLLECTOR;
      const chipNet = netOf(chipNets, playerId);
      // A difference the organizer takes on is not part of their play
      const share = host && covering ? ZERO : cents(netOf(outcome.nets, playerId) - chipNet);
      const insurance = !host && playerId === insuranceOwnerId ? insuranceNet : ZERO;
      const wage = paid("wage", playerId);
      const tableFee = paid("table_fee", playerId);
      return {
        playerId,
        boughtChips,
        cashedOutChips,
        chipNet,
        share,
        insurance,
        wage,
        tableFee,
        total: cents(chipNet + share + insurance - wage - tableFee),
      };
    });

  const hasInsurance = ledger.some((p) => p.playerId === INSURANCE_PLAYER_ID);
  return {
    id: game.id,
    organizerId: game.organizerId,
    // The game's own, so a game that never kept its time is not made again on every read
    basis: summaryBasis(
      game,
      events.map(({ id }) => id),
    ),
    startedAt: game.createdAt,
    day,
    settledAt,
    ...(game.timer && { playedMs: timerElapsedMs(game.timer, settledAt) }),
    currency: game.currency,
    chipRatio: game.chipRatio,
    smallBlindChips: game.smallBlindChips,
    bigBlindChips: game.bigBlindChips,
    playerCount: players.length,
    income: {
      rake: netOf(outcome.nets, RAKE_PLAYER_ID),
      insurance: insuranceOwnerId === ORGANIZER_COLLECTOR ? insuranceNet : ZERO,
      wage: receives ? paid("wage") : ZERO,
      tableFee: receives ? paid("table_fee") : ZERO,
    },
    ...(hasInsurance && { insuranceOwnerId }),
    difference: outcome.difference,
    ...(game.imbalanceHandling && { imbalanceHandling: game.imbalanceHandling }),
    absorbed: covering ? cents(-outcome.difference) : ZERO,
    players,
    ...(collectorId !== undefined && { collectorId }),
    transfers: withMarks(game, transfers),
  };
}
