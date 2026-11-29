import {
  type ChipRatio,
  type Currency,
  type GameSummary,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  type SummaryPlayer,
} from "@holdem-knight/core";
import { t } from "@/i18n";

/**
 * One game the account played, from any host: a game of its own books, where it sat as the host's
 * own record, or another host's game, from the copy of the record assigned to it (ADR 0058). What
 * a player's report reads of a summary, so the report and the curve take it as they take one.
 */
export interface PlayedGame {
  /** `<space>/<game>`: a game's ID is its own only within its space */
  readonly id: string;
  readonly spaceId: string;
  readonly gameId: string;
  /** A game of the account's own books */
  readonly own: boolean;
  readonly day: string;
  readonly startedAt: number;
  readonly playedMs?: number | undefined;
  readonly currency: Currency;
  readonly chipRatio: ChipRatio;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  /**
   * The account's row as it is stored, the summary's or the copy's, under the organizer's own ID
   * whichever space it is from, so one ID reads them all
   */
  readonly players: readonly SummaryPlayer[];
}

/** What the Host chip stands at for the account's own games. Any other value is a space. */
export const OWN_HOST = "me";

/** Whose game it is, as the Host chip names it: the account's own, or a space. */
export const hostOf = (game: Pick<PlayedGame, "own" | "spaceId">) =>
  game.own ? OWN_HOST : game.spaceId;

const gameOf = (
  from: Pick<
    GameSummary,
    | "day"
    | "startedAt"
    | "playedMs"
    | "currency"
    | "chipRatio"
    | "smallBlindChips"
    | "bigBlindChips"
  >,
) => ({
  day: from.day,
  startedAt: from.startedAt,
  ...(from.playedMs !== undefined && { playedMs: from.playedMs }),
  currency: from.currency,
  chipRatio: from.chipRatio,
  smallBlindChips: from.smallBlindChips,
  bigBlindChips: from.bigBlindChips,
});

/**
 * The account's games in one set: those of its own books with a row for the host's own record,
 * then each copy read, keyed by space and game. A copy of the account's own space is never one of
 * them, as the copies are read only for the spaces of other hosts.
 */
export function playedGames(
  summaries: readonly GameSummary[],
  copies: readonly PlayerGameView[],
): PlayedGame[] {
  const own = summaries.flatMap((summary): PlayedGame[] => {
    const row = summary.players.find((p) => p.playerId === ORGANIZER_PLAYER_ID);
    if (!row) return [];
    return [
      {
        id: `${summary.organizerId}/${summary.id}`,
        spaceId: summary.organizerId,
        gameId: summary.id,
        own: true,
        ...gameOf(summary),
        players: [row],
      },
    ];
  });
  const ownSpaces = new Set(own.map((game) => game.spaceId));
  const theirs = copies
    .filter((copy) => !ownSpaces.has(copy.organizerId))
    .map(
      (copy): PlayedGame => ({
        id: `${copy.organizerId}/${copy.gameId}`,
        spaceId: copy.organizerId,
        gameId: copy.gameId,
        own: false,
        ...gameOf(copy),
        players: [{ ...copy.result, playerId: ORGANIZER_PLAYER_ID }],
      }),
    );
  // One game once, whichever way it came
  const seen = new Set<string>();
  return [...own, ...theirs].filter((game) => !seen.has(game.id) && seen.add(game.id));
}

/** A host an assignment names: their space, the name they show now and the record's name. */
export interface AssignedHost {
  readonly spaceId: string;
  readonly hostName: string;
  readonly recordName: string;
}

/**
 * What each host is called on 我的 and on a game of theirs, by space: the name they show, or where
 * two hosts show the same one, the name with the record's in brackets, 老王（阿杰）.
 */
export function hostNames(hosts: readonly AssignedHost[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const { hostName } of hosts) count.set(hostName, (count.get(hostName) ?? 0) + 1);
  return new Map(
    hosts.map(({ spaceId, hostName, recordName }) => [
      spaceId,
      (count.get(hostName) ?? 0) > 1 ? t.me.played.bracketed(hostName, recordName) : hostName,
    ]),
  );
}

/** A ratio as the bar writes it: so many chips to one point, `1 : 1`. */
export const ratioText = ({ chips, amount }: ChipRatio) => `${chips} : ${amount / 100}`;
