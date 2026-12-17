import {
  CURRENCIES,
  type Currency,
  type GameSummary,
  INCOME_ITEMS,
  type IncomeItem,
  type IncomeReport,
  incomeReport,
  inPeriod,
  PERIOD_CHOICES,
  type PeriodChoice,
  periodOf,
} from "@holdem-knight/core";
import {
  type FilterChoices,
  filterRows,
  inForce,
  matchesFilter,
  readChoices,
} from "./income-filter";

/*
 * What 收益 and 转账 show, as this browser keeps it, and how each page resolves it against the
 * games there are. The pages and their previews on 我的 read it through these, so a preview
 * always equals the page it leads to.
 */

/** The currencies there are games in, in the app's own order. */
export const currenciesOf = (summaries: readonly GameSummary[]) =>
  CURRENCIES.filter((c) => summaries.some((s) => s.currency === c));

/**
 * The currency a page shows: the one kept, where there are games in it; otherwise panda points
 * where there are any, and the newest game's currency where there are none.
 */
export function currencyShown(
  summaries: readonly GameSummary[],
  kept: Currency | undefined,
): Currency | undefined {
  const currencies = currenciesOf(summaries);
  if (kept && currencies.includes(kept)) return kept;
  if (currencies.includes("CNY")) return "CNY";
  const newest = summaries.reduce<GameSummary | undefined>(
    (a, b) => (a && a.startedAt >= b.startedAt ? a : b),
    undefined,
  );
  return newest?.currency;
}

// --- 收益 ---

export const INCOME_VIEW_KEY = "income.view.2";
export const INCOME_ITEMS_KEY = "income.items";

/** What 收益 shows, as it was left: the period, and the games it is narrowed to. */
export interface IncomeView {
  readonly period: PeriodChoice;
  /** Missing for the currency the page opens on. */
  readonly currency?: Currency | undefined;
  /**
   * Chip ratios and blinds as `ratioKey` and `blindsKey` give them, any of which a game may have.
   * Missing or empty for any.
   */
  readonly ratio?: readonly string[] | undefined;
  readonly blinds?: readonly string[] | undefined;
}

export const INCOME_VIEW_FALLBACK: IncomeView = { period: "thisMonth" };

/** Reads a kept view. A ratio or blinds kept as one value, as before, reads as a list of one. */
export function parseIncomeView(stored: unknown): IncomeView | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const { period, currency, ratio, blinds } = stored as Record<string, unknown>;
  const kept = PERIOD_CHOICES.find((choice) => choice === period);
  if (!kept) return undefined;
  return {
    period: kept,
    currency: CURRENCIES.find((c) => c === currency),
    ratio: readChoices(ratio),
    blinds: readChoices(blinds),
  };
}

/** The items counted, as this browser keeps them. Anything else kept gives way to all four. */
export function parseIncomeItems(stored: unknown): IncomeItem[] | undefined {
  if (!Array.isArray(stored)) return undefined;
  return INCOME_ITEMS.filter((item) => stored.includes(item));
}

/** What 收益 shows for a kept view, resolved against the games there are. */
export interface IncomeShown {
  readonly currencies: readonly Currency[];
  readonly currency: Currency;
  readonly period: PeriodChoice;
  readonly days: ReturnType<typeof periodOf>;
  /**
   * The ratios and blinds the panel offers: those of the period's games in the currency, a kind
   * with fewer than two left empty
   */
  readonly choices: FilterChoices;
  /** The ratios and blinds in force: a kept one the panel does not offer counts as none */
  readonly ratio: readonly string[];
  readonly blinds: readonly string[];
  /** The games of the currency, ratio and blinds in force, of every period */
  readonly narrowed: readonly GameSummary[];
  readonly report: IncomeReport;
}

/** A kept view of 收益 resolved as far as which games it is narrowed to. */
function incomeNarrowed(summaries: readonly GameSummary[], view: IncomeView, today: string) {
  const currencies = currenciesOf(summaries);
  // There is at least one game, so there is a currency
  const currency = currencyShown(summaries, view.currency) as Currency;
  const { period } = view;
  const days = periodOf(period, today);
  const choices = filterRows(
    summaries.filter((s) => inPeriod(days, s.day)),
    currency,
  );
  const ratio = inForce(view.ratio, choices.ratios);
  const blinds = inForce(view.blinds, choices.blinds);
  const narrowed = summaries.filter((s) => matchesFilter(s, { currency, ratio, blinds }));
  return { currencies, currency, period, days, choices, ratio, blinds, narrowed };
}

/** Resolves a kept view of 收益. There must be at least one game. */
export function incomeShown(
  summaries: readonly GameSummary[],
  view: IncomeView,
  items: readonly IncomeItem[],
  today: string,
): IncomeShown {
  const shown = incomeNarrowed(summaries, view, today);
  const { currency, days, narrowed } = shown;
  return { ...shown, report: incomeReport(narrowed, { currency, items }, days) };
}

/**
 * The number of games 收益 would show in another period, the view otherwise as it is. The filters
 * are resolved again for that period: one it does not offer narrows nothing there, though it may be
 * in force in the period on show.
 */
export function incomeCount(
  summaries: readonly GameSummary[],
  view: IncomeView,
  period: PeriodChoice,
  today: string,
): number {
  const { days, narrowed } = incomeNarrowed(summaries, { ...view, period }, today);
  return narrowed.filter((s) => inPeriod(days, s.day)).length;
}

// --- 转账 ---

export const TRANSFERS_VIEW_KEY = "transfers.view";

/** What 转账 shows, as it was left. */
export interface TransfersView {
  /** The transfers made, or the ones still to make */
  readonly done: boolean;
  /** Narrows the transfers made to the games of a period. The ones to make are never narrowed */
  readonly period: PeriodChoice;
  /** Missing for the currency the page opens on */
  readonly currency?: Currency | undefined;
}

export const TRANSFERS_VIEW_FALLBACK: TransfersView = { done: false, period: "thisMonth" };

export function parseTransfersView(stored: unknown): TransfersView | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const { done, period, currency } = stored as Record<string, unknown>;
  const kept = PERIOD_CHOICES.find((choice) => choice === period);
  if (typeof done !== "boolean" || !kept) return undefined;
  return { done, period: kept, currency: CURRENCIES.find((c) => c === currency) };
}
