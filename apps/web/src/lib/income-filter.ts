import type { Currency, Game } from "@holdem-knight/core";
import { BLIND_PICKS, RATIO_PICKS } from "./game-picks";

/**
 * The games a page counts: of one currency, and of any of the ratios and blinds chosen. None
 * chosen of a kind, or the kind missing, narrows nothing by it.
 */
export interface IncomeFilter {
  readonly currency: Currency;
  /** As `ratioKey` gives them. Empty or missing for any ratio. */
  readonly ratio?: readonly string[] | undefined;
  /** As `blindsKey` gives them. Empty or missing for any blinds. */
  readonly blinds?: readonly string[] | undefined;
}

/** What of a game or of its summary a filter goes by. */
export type Filtered = Pick<Game, "currency" | "chipRatio" | "smallBlindChips" | "bigBlindChips">;

export const ratioKey = ({ chipRatio }: Filtered) => `${chipRatio.chips}:${chipRatio.amount}`;
export const blindsKey = (game: Filtered) => `${game.smallBlindChips}/${game.bigBlindChips}`;

/**
 * The ratios and blinds there are to choose from: those a new game offers that some of these
 * games have, in the currency where one is given. Ratios and blinds typed in by hand are not offered.
 */
export function filterChoices(games: readonly Filtered[], currency: Currency | "all") {
  const own = games.filter((game) => currency === "all" || game.currency === currency);
  return {
    ratios: RATIO_PICKS.map(({ chips }) => ({ value: `${chips}:100`, chips })).filter(({ value }) =>
      own.some((game) => ratioKey(game) === value),
    ),
    blinds: BLIND_PICKS.map(({ small, big, label }) => ({
      value: label,
      name: `${small} / ${big}`,
    })).filter(({ value }) => own.some((game) => blindsKey(game) === value)),
  };
}

export type FilterChoices = ReturnType<typeof filterChoices>;

/** A row of the filter panel shows only with at least this many values to choose among. */
export const ROW_AT_LEAST = 2;

/**
 * The ratios and blinds the panel shows rows for: as `filterChoices`, with a kind that has fewer
 * than two values left empty, as its row does not appear.
 */
export function filterRows(games: readonly Filtered[], currency: Currency | "all"): FilterChoices {
  const { ratios, blinds } = filterChoices(games, currency);
  return {
    ratios: ratios.length >= ROW_AT_LEAST ? ratios : [],
    blinds: blinds.length >= ROW_AT_LEAST ? blinds : [],
  };
}

/**
 * The values kept that are on offer, in the order offered. One no longer offered is dropped, and a
 * row not shown (offered empty) narrows nothing.
 */
export function inForce(
  kept: readonly string[] | undefined,
  offered: readonly { readonly value: string }[],
): string[] {
  return offered.map(({ value }) => value).filter((value) => kept?.includes(value) ?? false);
}

/** Whether a value matches what is chosen of its kind: any of them, or anything with none. */
export const matchesAny = (chosen: readonly string[] | undefined, value: string) =>
  chosen === undefined || chosen.length === 0 || chosen.includes(value);

/** Whether a game or its summary passes a filter: its currency, and any of each kind chosen. */
export const matchesFilter = (game: Filtered, filter: IncomeFilter) =>
  game.currency === filter.currency &&
  matchesAny(filter.ratio, ratioKey(game)) &&
  matchesAny(filter.blinds, blindsKey(game));

/**
 * Reads back what was kept for one kind of choice: a list of values now, or one value as it was
 * kept before, which reads as a list of one. Anything else is none.
 */
export function readChoices(stored: unknown): string[] {
  if (typeof stored === "string") return [stored];
  if (!Array.isArray(stored)) return [];
  return stored.filter((value): value is string => typeof value === "string");
}

/** A tap on a value: lit, it goes out; else it is lit with the others. In the order offered. */
export function toggled(
  chosen: readonly string[],
  value: string,
  offered: readonly string[],
): string[] {
  return offered.filter((option) =>
    option === value ? !chosen.includes(option) : chosen.includes(option),
  );
}
