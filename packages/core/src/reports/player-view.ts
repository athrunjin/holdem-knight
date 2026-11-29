/**
 * What a player reads of a settled game: a copy cut from its summary, which the host's app writes
 * for every player in it and a linked account reads (ADR 0055). Every amount is the summary's own,
 * so a player's copy and the host's reports never differ.
 */
import {
  type CounterpartyRole,
  type Game,
  type GameSummary,
  INSURANCE_PLAYER_ID,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  type PlayerViewTerms,
  type PlayerViewTransfer,
} from "../domain";

/** What the host's books call each record, by its ID. */
export type PlayerNames = ReadonlyMap<string, string>;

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

/**
 * A player's copy of a settled game, cut from the game's summary, or `undefined` for a record with
 * no row in it and for the host's own record, whose host reads the books themselves. Names come
 * from the host's books as they are when the copy is written.
 */
export function playerGameView(
  game: Game,
  summary: GameSummary,
  playerId: string,
  names: PlayerNames,
): PlayerGameView | undefined {
  if (summary.id !== game.id || summary.organizerId !== game.organizerId) {
    throw new Error(`The summary ${summary.id} is not of the game ${game.id}`);
  }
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

  return {
    gameId: game.id,
    organizerId: game.organizerId,
    playerId,
    basis: summary.basis,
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
  };
}

/** The copies of a settled game, one for every player in its summary but the host's own record. */
export function playerGameViews(
  game: Game,
  summary: GameSummary,
  names: PlayerNames,
): PlayerGameView[] {
  return summary.players.flatMap(({ playerId }) => {
    const view = playerGameView(game, summary, playerId, names);
    return view ? [view] : [];
  });
}

/**
 * Whether the copies kept of a game are the ones its summary gives: one for each of its players
 * but the host's own record, of those `kept` says are copied, each cut from a summary with the
 * same basis. A name changed since is not looked at: copies are written again when their summary
 * is (ADR 0055).
 */
export function areViewsCurrent(
  summary: GameSummary,
  views: readonly Pick<PlayerGameView, "playerId" | "basis">[],
  kept: (playerId: string) => boolean = () => true,
): boolean {
  const expected = summary.players
    .map(({ playerId }) => playerId)
    .filter((id) => id !== ORGANIZER_PLAYER_ID && kept(id));
  const there = new Set(views.map(({ playerId }) => playerId));
  return (
    views.length === expected.length &&
    there.size === expected.length &&
    expected.every((id) => there.has(id)) &&
    views.every(({ basis }) => basis === summary.basis)
  );
}
