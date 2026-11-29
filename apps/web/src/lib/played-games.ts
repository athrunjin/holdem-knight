import {
  type Cents,
  type ChipRatio,
  type Currency,
  cents,
  type Game,
  type GameSummary,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  type SummaryPlayer,
} from "@holdem-knight/core";
import { t } from "@/i18n";
import { GAME_OPTIONS, type GameOption } from "./game-history";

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
  /**
   * The options the game was played under that its row names, in their fixed order: an own game's
   * as its settings have them, another host's from its copy's terms. Never the rake, the host's own.
   */
  readonly options: readonly PlayedOption[];
  /** The transfers still open that the account is part of, as the corner of its row marks them */
  readonly open: OpenTransfers;
}

/** An option a played game's row names: any but the rake. */
export type PlayedOption = Exclude<GameOption, "rake">;

/**
 * Whether the account still has a transfer to pay (`pay`) or to receive (`receive`) that is not
 * marked done. One the host set down as a bad debt is still open for the player.
 */
export interface OpenTransfers {
  readonly pay: boolean;
  readonly receive: boolean;
}

/** The options of a game or a copy's terms that are on, without the rake, in their fixed order. */
const optionsOf = (rules: Partial<Record<GameOption, unknown>>): PlayedOption[] =>
  GAME_OPTIONS.filter(
    (option): option is PlayedOption => option !== "rake" && rules[option] !== undefined,
  );

/** One part of what a played game came to for the account, as its row spells it out. */
export interface PlayedPart {
  readonly key: "play" | "shared" | "insurance" | "wage" | "tableFee";
  readonly amount: Cents;
}

/**
 * What a played game came to for the account, its row's `total`, and the parts it is made of in
 * the order the row spells them out: the chips, the share of a split difference, the insurance
 * result of the player who takes it, then the wages and the table fee as what they took off. Only
 * the parts that are not 0; with the chips alone there is nothing to spell out, and none at all.
 */
export function playedParts(row: SummaryPlayer): {
  readonly total: Cents;
  readonly parts: readonly PlayedPart[];
} {
  const parts: PlayedPart[] = [
    { key: "play", amount: row.chipNet },
    { key: "shared", amount: row.share },
    { key: "insurance", amount: row.insurance },
    { key: "wage", amount: cents(-row.wage) },
    { key: "tableFee", amount: cents(-row.tableFee) },
  ];
  const shown = parts.filter(({ amount }) => amount !== 0);
  return {
    total: row.total,
    parts: shown.length === 1 && shown[0]?.key === "play" ? [] : shown,
  };
}

/** A game the account played, at any host's, as its row in a list of played games draws it. */
export interface PlayedRow {
  /** The day it started where it was played, which the list's period goes by */
  readonly day: string;
  readonly startedAt: number;
  readonly currency: Currency;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  readonly options: readonly PlayedOption[];
  /** What it came to for the account, and its parts, as `playedParts` gives them */
  readonly total: Cents;
  readonly parts: readonly PlayedPart[];
  readonly open: OpenTransfers;
  /** A game of the account's own books opens on its settlement; another host's on its own page */
  readonly opens:
    | { readonly own: true; readonly gameId: string }
    | { readonly own: false; readonly spaceId: string; readonly gameId: string };
  /**
   * Listed on 牌局, whose games lead back there: an own game's settlement page to the main view,
   * as it does with nothing said, and another host's page to 牌局. Missing, they lead back to 我的.
   */
  readonly from?: "games";
}

/** The row of a played game, leading back to 牌局 (`games`) or, with nothing said, to 我的. */
export function playedRow(game: PlayedGame, from?: "games"): PlayedRow {
  const row = game.players[0];
  const { total, parts } = row ? playedParts(row) : { total: cents(0), parts: [] };
  return {
    day: game.day,
    startedAt: game.startedAt,
    currency: game.currency,
    smallBlindChips: game.smallBlindChips,
    bigBlindChips: game.bigBlindChips,
    options: game.options,
    total,
    parts,
    open: game.open,
    opens: game.own
      ? { own: true, gameId: game.gameId }
      : { own: false, spaceId: game.spaceId, gameId: game.gameId },
    ...(from && { from }),
  };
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
  /** The account's own games, for the options each was played under */
  ownGames: readonly (Pick<Game, "id"> & Partial<Record<GameOption, unknown>>)[] = [],
): PlayedGame[] {
  const own = summaries.flatMap((summary): PlayedGame[] => {
    const row = summary.players.find((p) => p.playerId === ORGANIZER_PLAYER_ID);
    if (!row) return [];
    const game = ownGames.find(({ id }) => id === summary.id);
    // The transfers the organizer's seat is part of
    const open = summary.transfers.filter(({ done }) => !done);
    return [
      {
        id: `${summary.organizerId}/${summary.id}`,
        spaceId: summary.organizerId,
        gameId: summary.id,
        own: true,
        ...gameOf(summary),
        players: [row],
        options: game ? optionsOf(game) : [],
        open: {
          pay: open.some(({ from }) => from === ORGANIZER_PLAYER_ID),
          receive: open.some(({ to }) => to === ORGANIZER_PLAYER_ID),
        },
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
        options: optionsOf(copy.terms),
        open: {
          pay: copy.transfers.some(({ direction, done }) => direction === "pay" && !done),
          receive: copy.transfers.some(({ direction, done }) => direction === "receive" && !done),
        },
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
