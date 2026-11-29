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
 * then each copy read, keyed by space and game. A copy of one of the account's own spaces is never
 * one of them, whether or not it has a game of its own there.
 */
export function playedGames(
  summaries: readonly GameSummary[],
  copies: readonly PlayerGameView[],
  ownSpaces: ReadonlySet<string>,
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
  const mine = new Set([...ownSpaces, ...summaries.map((summary) => summary.organizerId)]);
  const theirs = copies
    .filter((copy) => !mine.has(copy.organizerId))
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
  // A host with no name to show is called by the word for a host, never an empty pill
  const shown = ({ hostName }: AssignedHost) => hostName.trim() || t.ui.roleSwitch.host;
  const count = new Map<string, number>();
  for (const host of hosts) count.set(shown(host), (count.get(shown(host)) ?? 0) + 1);
  return new Map(
    hosts.map((host) => {
      const name = shown(host);
      return [
        host.spaceId,
        (count.get(name) ?? 0) > 1 && host.recordName.trim() !== ""
          ? t.me.played.bracketed(name, host.recordName)
          : name,
      ];
    }),
  );
}

/** What a host is called where nothing names them: the word for a host. */
export const hostNameOf = (names: ReadonlyMap<string, string>, spaceId: string) =>
  names.get(spaceId) || t.ui.roleSwitch.host;

/** What the page of a game the account played in at another host's shows. */
export type CopyShown =
  | { readonly kind: "reading" }
  | { readonly kind: "offline" }
  | { readonly kind: "gone" }
  | { readonly kind: "shown"; readonly copy: PlayerGameView; readonly host: string };

/**
 * Which copy the page of `spaceId` / `gameId` is of, once it is known: only one of a space the
 * account holds a confirmed record in and does not own. Any other space is gone, and nothing of
 * it is read.
 */
export function copyShown({
  session,
  assignments,
  copies,
  ownSpaces,
  spaceId,
  gameId,
}: {
  /** `unavailable` where the app cannot sign in */
  readonly session: "unavailable" | "loading" | "signed-out" | "signed-in";
  /** As read: missing while read for the first time (`loading`) or not read at all */
  readonly assignments: {
    readonly data: readonly (AssignedHost & { readonly status: string })[] | null | undefined;
    readonly loading: boolean;
  };
  readonly copies: readonly PlayerGameView[] | null | undefined;
  readonly ownSpaces: ReadonlySet<string>;
  readonly spaceId: string;
  readonly gameId: string;
}): CopyShown {
  if (session === "unavailable" || session === "signed-out") return { kind: "gone" };
  if (ownSpaces.has(spaceId)) return { kind: "gone" };
  if (session === "loading") return { kind: "reading" };
  if (assignments.data === undefined) {
    return assignments.loading ? { kind: "reading" } : { kind: "gone" };
  }
  if (assignments.data === null) return { kind: "offline" };
  const confirmed = assignments.data.filter(
    ({ status, spaceId: space }) => status === "confirmed" && !ownSpaces.has(space),
  );
  if (!confirmed.some((a) => a.spaceId === spaceId)) return { kind: "gone" };
  if (copies === undefined) return { kind: "reading" };
  if (copies === null) return { kind: "offline" };
  const copy = copies.find((c) => c.organizerId === spaceId && c.gameId === gameId);
  if (!copy) return { kind: "gone" };
  return { kind: "shown", copy, host: hostNameOf(hostNames(confirmed), spaceId) };
}

/** Where the page of another host's game was opened from, as its search says: 牌局, or nothing said. */
export interface PlayedFrom {
  readonly from?: "games";
}

/** The page's search, kept only where it names 牌局; anything else leads back to 我的. */
export const playedFrom = (search: Readonly<Record<string, unknown>>): PlayedFrom =>
  search.from === "games" ? { from: "games" } : {};

/** Where the page leads back to, and what that is called: 牌局 when opened from it, else 我的. */
export const backOf = ({ from }: PlayedFrom) =>
  from === "games"
    ? ({ to: "/", label: t.game.transfers.backToTheMainView } as const)
    : ({ to: "/me", label: t.me.income.back } as const);

/**
 * Whether a place in the app is the page of another host's game opened from 牌局, which lights the
 * 牌局 tab rather than 我的's.
 */
export const isPlayedFromGames = (pathname: string, search: unknown) =>
  pathname.startsWith("/me/games/") &&
  typeof search === "object" &&
  search !== null &&
  playedFrom(search as Record<string, unknown>).from === "games";

/** A ratio as the bar writes it: so many chips to one point, `1 : 1`. */
export const ratioText = ({ chips, amount }: ChipRatio) => `${chips} : ${amount / 100}`;
