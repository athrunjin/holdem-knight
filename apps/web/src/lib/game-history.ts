import {
  CURRENCIES,
  type Currency,
  type Game,
  type GameSummary,
  gameStage,
  inPeriod,
  PERIOD_CHOICES,
  type PeriodChoice,
  periodOf,
} from "@holdem-knight/core";
import { gameDay } from "./game-day";
import { blindsKey, filterRows, inForce, matchesAny, ratioKey, readChoices } from "./income-filter";

/** What a game can charge or offer, in the order shown. */
export const GAME_OPTIONS = ["insurance", "wage", "tableFee", "rake"] as const;
export type GameOption = (typeof GAME_OPTIONS)[number];

export interface HistoryView {
  /** The days the games started on, as the income page cuts them */
  readonly period: PeriodChoice;
  readonly currency: Currency | "all";
  /** Chip ratios and blinds as `ratioKey` and `blindsKey` give them, any of which a game may have. Empty for any. */
  readonly ratio: readonly string[];
  readonly blinds: readonly string[];
  /** Lists only the games still owed transfers. Off lists them all. */
  readonly onlyUnsettled: boolean;
  /** The options a listed game may have on. A game with one that is missing here is left out. */
  readonly options: readonly GameOption[];
  readonly newestFirst: boolean;
}

export const DEFAULT_HISTORY_VIEW: HistoryView = {
  period: "thisMonth",
  currency: "all",
  ratio: [],
  blinds: [],
  onlyUnsettled: false,
  options: GAME_OPTIONS,
  newestFirst: true,
};

/** How the history section was left: unfolded or not, and what it shows. */
export interface HistoryState {
  readonly open: boolean;
  readonly view: HistoryView;
}

/** History is unfolded until it has been left another way. */
export const DEFAULT_HISTORY_STATE: HistoryState = {
  open: true,
  view: DEFAULT_HISTORY_VIEW,
};

const PERIODS: readonly unknown[] = PERIOD_CHOICES;
const CURRENCY_CHOICES: readonly unknown[] = ["all", ...CURRENCIES];

/**
 * Reads back a state that was kept between visits. Anything that is not one gives nothing. Whether
 * the filters were on show, which an older state kept, is no longer read. A ratio or blinds kept as
 * one value, as before several could be chosen, reads as a list of one.
 */
export function parseHistoryState(stored: unknown): HistoryState | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const { open, view } = stored as Record<string, unknown>;
  if (typeof open !== "boolean") return undefined;
  if (typeof view !== "object" || view === null) return undefined;
  const { period, currency, ratio, blinds, onlyUnsettled, options, newestFirst } = view as Record<
    string,
    unknown
  >;
  if (!PERIODS.includes(period)) return undefined;
  if (!CURRENCY_CHOICES.includes(currency) || !Array.isArray(options)) return undefined;
  if (typeof newestFirst !== "boolean" || typeof onlyUnsettled !== "boolean") return undefined;
  return {
    open,
    view: {
      period: period as PeriodChoice,
      currency: currency as Currency | "all",
      ratio: readChoices(ratio),
      blinds: readChoices(blinds),
      onlyUnsettled,
      options: GAME_OPTIONS.filter((option) => options.includes(option)),
      newestFirst,
    },
  };
}

/** The view with every filter as it starts, the currency too, and its period and order kept. */
export function clearedView(view: HistoryView): HistoryView {
  return {
    ...view,
    currency: "all",
    ratio: [],
    blinds: [],
    onlyUnsettled: false,
    options: GAME_OPTIONS,
  };
}

export function hasOption(game: Game, option: GameOption) {
  return game[option] !== undefined;
}

/**
 * Whether a settled game still has transfers to be made, bad debts aside. Its summary says so from
 * the transfers themselves, each with its tick. Until that is read, the game's own saved mark stands in, which a
 * game brought in from elsewhere may lack.
 */
export function owesTransfers(game: Game, summary: GameSummary | undefined): boolean {
  if (game.status !== "settled") return false;
  return summary
    ? summary.transfers.some(({ done, bad }) => !done && !bad)
    : gameStage({ status: game.status, allReceived: game.allReceived }) === "pending";
}

/** Whether a settled game has a transfer set down as a bad debt. */
export function hasBadDebt(summary: GameSummary | undefined): boolean {
  return summary?.transfers.some(({ done, bad }) => !done && bad) ?? false;
}

const settledIn = (games: readonly Game[], view: HistoryView, today: string) => {
  const days = periodOf(view.period, today);
  return games.filter((game) => game.status === "settled" && inPeriod(days, gameDay(game)));
};

/**
 * What the panel offers for a view, from the games behind it (settled, of its period and currency):
 * the ratios and blinds where there are two or more, 未结清 where one of them is unsettled, and each
 * option one of them has. What is not offered narrows nothing.
 */
export function historyChoices(
  games: readonly Game[],
  view: HistoryView,
  today: string,
  summaries: readonly GameSummary[] = [],
) {
  const behind = settledIn(games, view, today).filter(
    (game) => view.currency === "all" || game.currency === view.currency,
  );
  const summaryOf = new Map(summaries.map((summary) => [summary.id, summary]));
  return {
    ...filterRows(behind, view.currency),
    unsettled: behind.some((game) => owesTransfers(game, summaryOf.get(game.id))),
    options: GAME_OPTIONS.filter((option) => behind.some((game) => hasOption(game, option))),
  };
}

/**
 * The view as it narrows: the ratios, blinds and options kept that are offered, and 未结清 only
 * where it is. The rest of what was kept counts as nothing chosen.
 */
export function historyInForce(
  games: readonly Game[],
  view: HistoryView,
  today: string,
  summaries: readonly GameSummary[] = [],
) {
  const choices = historyChoices(games, view, today, summaries);
  return {
    choices,
    ratio: inForce(view.ratio, choices.ratios),
    blinds: inForce(view.blinds, choices.blinds),
    onlyUnsettled: choices.unsettled && view.onlyUnsettled,
    /** The options offered that are switched off */
    off: choices.options.filter((option) => !view.options.includes(option)),
  };
}

/**
 * Settled games that match the view, ordered by when each started. In a row lit values are
 * alternatives: a game passes with any of them. A value the view's period no longer offers counts
 * as none chosen.
 */
export function historyGames(
  games: readonly Game[],
  view: HistoryView,
  today: string,
  summaries: readonly GameSummary[] = [],
): Game[] {
  const summaryOf = new Map(summaries.map((summary) => [summary.id, summary]));
  const { ratio, blinds, onlyUnsettled, off } = historyInForce(games, view, today, summaries);
  return settledIn(games, view, today)
    .filter(
      (game) =>
        (!onlyUnsettled || owesTransfers(game, summaryOf.get(game.id))) &&
        (view.currency === "all" || game.currency === view.currency) &&
        matchesAny(ratio, ratioKey(game)) &&
        matchesAny(blinds, blindsKey(game)) &&
        off.every((option) => !hasOption(game, option)),
    )
    .sort((a, b) => (view.newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));
}
