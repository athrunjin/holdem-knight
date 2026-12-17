/**
 * What a player reads of a settled game: a copy cut from its summary, which the host's app writes
 * for every player in it and a linked account reads (ADR 0055). Every amount of their row is the
 * summary's own, so a player's copy and the host's reports never differ. The lines their row is
 * made of on the settlement page, their record, charges and insurance, are cut from the same
 * books, and a copy whose lines do not add up to its row is written without them, marked.
 */
import type { Charge, ChargeClock } from "../charges";
import {
  type CounterpartyRole,
  type Game,
  type GameSummary,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  ORGANIZER_PLAYER_ID,
  type Player,
  type PlayerGameView,
  type PlayerRecordEntry,
  type PlayerViewInsurance,
  type PlayerViewTerms,
  type PlayerViewTransfer,
  RAKE_PLAYER_ID,
  type SummaryPlayer,
} from "../domain";
import { gamePlayerNames, gameRecord, ledgerTotals, type RecordEntry } from "../ledger";
import { type Cents, cents, sum } from "../money";
import { chipDifference } from "../settlement";
import { netOf, type SettledBooks, settleBooks } from "./summary";

/** What each record is called in a game's copies, by its ID. */
export type PlayerNames = ReadonlyMap<string, string>;

/**
 * What the host's books call each record in a game, for its copies: as on the settlement page,
 * where namesakes read `_1`, `_2` by the order they sat down (ADR 0043), and by their plain name
 * where they are not in it. The host's own record takes no part in telling namesakes apart, since
 * in a game it is the organizer's seat (ADR 0051).
 */
export function copyNames(
  events: readonly LedgerEvent[],
  players: readonly Player[],
): Map<string, string> {
  const others = players.filter(({ id }) => id !== ORGANIZER_PLAYER_ID);
  return new Map([
    ...players.map(({ id, name }): [string, string] => [id, name]),
    ...gamePlayerNames(events, others),
  ]);
}

/** The terms of the options that were on, as the game's settings state them. */
function termsOf(game: Game): PlayerViewTerms {
  const insurance = game.insurance && (({ oddsTableId: _, ...terms }) => terms)(game.insurance);
  return {
    ...(insurance && { insurance }),
    ...(game.tableFee && { tableFee: game.tableFee }),
    ...(game.wage && { wage: game.wage }),
    ...(game.rake && { rake: game.rake }),
    ...(game.insuranceInSplit && { insuranceInSplit: true as const }),
    ...(game.rakeInSplit && { rakeInSplit: true as const }),
  };
}

/** What a game's copies are cut from besides its summary. */
export interface ViewSource {
  readonly events: readonly LedgerEvent[];
  /** The clock the game's summary was made with, which its charges are worked out by. */
  readonly clock: ChargeClock;
}

/** The game's books as its settlement page has them, with its record. */
interface Cut {
  readonly record: readonly RecordEntry[];
  readonly books: SettledBooks;
}

/**
 * The table's figures the settlement page shows over its cards, as it works them out from the
 * books: the chips the people at the table bought, the insurance and rake seats left out, and the
 * chip difference before it was handled, over every seat (ADR 0057).
 */
export function tableChips({ ledger }: Pick<SettledBooks, "ledger">) {
  const people = ledger.filter(
    ({ playerId }) => playerId !== INSURANCE_PLAYER_ID && playerId !== RAKE_PLAYER_ID,
  );
  return {
    tableBoughtChips: ledgerTotals(people).boughtChips,
    differenceChips: chipDifference(ledger),
  };
}

/**
 * The books a game's copies are cut from, worked out once for all of them. Refuses a summary or a
 * ledger of another game, which would be cut into the copies.
 */
function cutOf(game: Game, summary: GameSummary, { events, clock }: ViewSource): Cut {
  if (summary.id !== game.id || summary.organizerId !== game.organizerId) {
    throw new Error(`The summary ${summary.id} is not of the game ${game.id}`);
  }
  const stray = events.find((e) => e.gameId !== game.id || e.organizerId !== game.organizerId);
  if (stray) throw new Error(`The event ${stray.id} is not of the game ${game.id}`);
  return { record: gameRecord(events), books: settleBooks(game, events, clock) };
}

/** What the charges of one kind come to, without those let off. */
const due = (
  charges: readonly Pick<Charge, "kind" | "amount" | "waived">[],
  kind: Charge["kind"],
) => sum(charges.filter((c) => c.kind === kind && !c.waived).map((c) => c.amount));

/**
 * The chips a record's entries bought: a buy-in or rebuy adds its chips, a Buy-in handed back
 * (`reduce`, `remove`) takes them off. Leaves, returns, stacks and insurance buy nothing.
 */
export function recordBoughtChips(record: readonly Pick<PlayerRecordEntry, "kind" | "chips">[]) {
  return record.reduce(
    (total, { kind, chips }) =>
      kind === "buy_in" || kind === "rebuy"
        ? total + chips
        : kind === "reduce" || kind === "remove"
          ? total - chips
          : total,
    0,
  );
}

/**
 * Whether the lines add up to the row they are part of. They do not where the books were worked
 * out otherwise than the summary was, say by another clock, or the record's Buy-ins are not the
 * chips the row says were bought, and a copy must not show them beside the summary's figures.
 */
function addsUp(
  result: SummaryPlayer,
  record: readonly PlayerRecordEntry[],
  charges: readonly Omit<Charge, "playerId">[],
  insurance: PlayerViewInsurance | undefined,
): boolean {
  const insuranceTotal: Cents = insurance
    ? cents(insurance.beforeSplit + insurance.share)
    : cents(0);
  return (
    recordBoughtChips(record) === result.boughtChips &&
    due(charges, "wage") === result.wage &&
    due(charges, "table_fee") === result.tableFee &&
    insuranceTotal === result.insurance
  );
}

/**
 * Kinds of the record a player's copy leaves out for now: pauses and resumes (ADR 0062), which an
 * older app could not read in a copy.
 */
const NOT_IN_COPIES: ReadonlySet<RecordEntry["kind"]> = new Set([
  "pause",
  "resume",
  "pause_undo",
  "resume_undo",
]);

/** The player's own entries of the game's record, oldest first, without whose they are. */
function recordOf(record: readonly RecordEntry[], playerId: string): PlayerRecordEntry[] {
  return record
    .filter((entry) => entry.playerId === playerId && !NOT_IN_COPIES.has(entry.kind))
    .map(({ id, kind, chips, occurredAt }) => ({ id, kind, chips, occurredAt }));
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

/**
 * The basis a copy keeps: a digest of its summary's, 16 characters whatever the summary's holds
 * (64-bit FNV-1a, over UTF-16 code units). The summary's own lists every transfer marked, with the
 * IDs on both sides and the amount: the other players' business, and longer with each mark (ADR
 * 0063). The digest only tells one basis from another; it is not encryption.
 */
export function viewBasis({ basis }: Pick<GameSummary, "basis">): string {
  let hash = FNV_OFFSET;
  for (let i = 0; i < basis.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(basis.charCodeAt(i))) * FNV_PRIME);
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * A player's copy of a settled game, cut from the game's summary and its ledger, or `undefined`
 * for a record with no row in it and for the host's own record, whose host reads the books
 * themselves. Names come from the host's books as they are when the copy is written.
 *
 * Of the ledger it takes only what is the player's own, as the settlement page shows it on their
 * card (`settleBooks`): their entries of the game's record (`gameRecord`), their time at the table
 * and charges, and for the player who takes the insurance its result and share of a split. Where
 * these do not add up to their row of the summary, the copy has none of them and says so
 * (`linesLeftOut`), and every other copy of the game is still whole.
 */
export function playerGameView(
  game: Game,
  summary: GameSummary,
  source: ViewSource,
  playerId: string,
  names: PlayerNames,
): PlayerGameView | undefined {
  return cutView(game, summary, cutOf(game, summary, source), playerId, names);
}

function cutView(
  game: Game,
  summary: GameSummary,
  { record, books }: Cut,
  playerId: string,
  names: PlayerNames,
): PlayerGameView | undefined {
  if (playerId === ORGANIZER_PLAYER_ID) return undefined;
  const result = summary.players.find((p) => p.playerId === playerId);
  if (!result) return undefined;

  const { collectorId } = summary;
  const roleOf = (id: string): CounterpartyRole =>
    id === ORGANIZER_PLAYER_ID
      ? "organizer"
      : id === INSURANCE_PLAYER_ID
        ? "insurance"
        : id === collectorId
          ? "collector"
          : "player";

  const transfers = summary.transfers
    .filter(({ from, to }) => from === playerId || to === playerId)
    .map(({ from, to, amount, done, doneAt, bad, badAt }): PlayerViewTransfer => {
      const pays = from === playerId;
      const other = pays ? to : from;
      const role = roleOf(other);
      const withName = role === "insurance" ? undefined : names.get(other);
      return {
        direction: pays ? "pay" : "receive",
        amount,
        with: role,
        ...(withName !== undefined && { withName }),
        done,
        ...(doneAt !== undefined && { doneAt }),
        ...(bad && { bad }),
        ...(badAt !== undefined && { badAt }),
      };
    });

  const waived = (game.waivedCharges ?? [])
    .filter((waiver) => waiver.playerId === playerId)
    .map(({ playerId: _, ...waiver }) => waiver);
  const name = names.get(playerId);

  const status = books.statuses.find((s) => s.playerId === playerId);
  const chargeStatus = status && (({ playerId: _, ...rest }) => rest)(status);
  const charges = books.charges
    .filter((charge) => charge.playerId === playerId)
    .map(({ playerId: _, ...charge }) => charge);
  // As the summary has it: only where the game had an insurance seat, and its result is theirs
  const beforeSplit = netOf(books.chipNets, INSURANCE_PLAYER_ID);
  const insurance: PlayerViewInsurance | undefined =
    summary.insuranceOwnerId === playerId
      ? {
          beforeSplit,
          share: cents(netOf(books.outcome.nets, INSURANCE_PLAYER_ID) - beforeSplit),
        }
      : undefined;
  const own = recordOf(record, playerId);
  const lines = addsUp(result, own, charges, insurance)
    ? {
        // Always there, if empty, so a copy that has none is known to be one written before
        record: own,
        ...(chargeStatus && { chargeStatus }),
        charges,
        ...(insurance && { insurance }),
      }
    : { linesLeftOut: true as const };

  return {
    gameId: game.id,
    organizerId: game.organizerId,
    playerId,
    basis: viewBasis(summary),
    ...(name !== undefined && { name }),
    startedAt: summary.startedAt,
    day: summary.day,
    settledAt: summary.settledAt,
    ...(summary.playedMs !== undefined && { playedMs: summary.playedMs }),
    ...(game.timeZone !== undefined && { timeZone: game.timeZone }),
    currency: summary.currency,
    chipRatio: summary.chipRatio,
    smallBlindChips: summary.smallBlindChips,
    bigBlindChips: summary.bigBlindChips,
    ...(game.buyInBigBlinds !== undefined && { buyInBigBlinds: game.buyInBigBlinds }),
    ...(game.handChips !== undefined && { handChips: game.handChips }),
    playerCount: summary.playerCount,
    terms: termsOf(game),
    difference: summary.difference,
    ...(summary.imbalanceHandling && { imbalanceHandling: summary.imbalanceHandling }),
    // Not lines of their row, so a copy written without its lines has them too
    ...tableChips(books),
    result,
    ...(waived.length > 0 && { waived }),
    plan:
      collectorId === undefined
        ? "fewest"
        : collectorId === ORGANIZER_PLAYER_ID
          ? "organizer"
          : "player",
    ...(collectorId === playerId && { collecting: true as const }),
    transfers,
    ...lines,
  };
}

/** The copies of a settled game, one for every player in its summary but the host's own record. */
export function playerGameViews(
  game: Game,
  summary: GameSummary,
  source: ViewSource,
  names: PlayerNames,
): PlayerGameView[] {
  const cut = cutOf(game, summary, source);
  return summary.players.flatMap(({ playerId }) => {
    const view = cutView(game, summary, cut, playerId, names);
    return view ? [view] : [];
  });
}

/**
 * Whether the copies kept of a game are the ones its summary gives: one for each of its players
 * but the host's own record, of those `kept` says are copied, each cut from a summary with the
 * same basis, holding the table's Buy-in and chip difference, and holding the player's record and
 * charges or marked as written without them. A copy written before copies held them is out of
 * date, so it is written again with them; one whose player has no entries or charges holds them
 * empty. One marked is not written again until its summary is, so a game whose lines cannot be
 * had is not tried again and again; it still needs the table's figures, which are not lines. A
 * name changed since is not looked at: copies are written again when their summary is (ADR 0055).
 */
export function areViewsCurrent(
  summary: GameSummary,
  views: readonly Pick<
    PlayerGameView,
    | "playerId"
    | "basis"
    | "record"
    | "charges"
    | "linesLeftOut"
    | "tableBoughtChips"
    | "differenceChips"
  >[],
  kept: (playerId: string) => boolean = () => true,
): boolean {
  const expected = summary.players
    .map(({ playerId }) => playerId)
    .filter((id) => id !== ORGANIZER_PLAYER_ID && kept(id));
  const there = new Set(views.map(({ playerId }) => playerId));
  const current = viewBasis(summary);
  return (
    views.length === expected.length &&
    there.size === expected.length &&
    expected.every((id) => there.has(id)) &&
    views.every(
      ({ basis, record, charges, linesLeftOut, tableBoughtChips, differenceChips }) =>
        basis === current &&
        tableBoughtChips !== undefined &&
        differenceChips !== undefined &&
        (linesLeftOut === true || (record !== undefined && charges !== undefined)),
    )
  );
}
