import { type Cents, type Currency, cents } from "@holdem-knight/core";
import { t } from "@/i18n";
import { CURRENCY_INFO, formatGameMoney } from "./currency";

/** The units a figure is shortened by, the larger first: 亿 and 万, or M and K. */
export type ShortUnits = typeof t.lib.currency.shortUnits;

type SignDisplay = "auto" | "exceptZero";

/**
 * The ways a figure can be written in a row, longest first: whole (`+¥1,250,002.30`), without its
 * cents (`+¥1,250,002`), then shortened by the larger unit it reaches (`+¥125万`, `+¥1.2M`), with
 * one decimal at most. Every step drops what is under it toward zero, so a shorter form never
 * reads more than the amount itself. A step that would write the same as the one before, or
 * nothing of the amount, is left out. Formatting only: no amount is changed.
 */
export function figureForms(
  value: Cents,
  currency: Currency,
  signDisplay: SignDisplay = "auto",
  units: ShortUnits = t.lib.currency.shortUnits,
): string[] {
  const forms = [formatGameMoney(value, currency, signDisplay)];
  // The remainder keeps the sign of the amount, so this drops the cents toward zero
  const whole = cents(value - (value % 100));
  if (whole !== value && whole !== 0) forms.push(formatGameMoney(whole, currency, signDisplay));
  const short = shortForm(value, currency, signDisplay, units);
  if (short !== undefined) forms.push(short);
  return forms;
}

/** The amount by the larger unit it reaches, one decimal at most, toward zero; none under both. */
function shortForm(
  value: Cents,
  currency: Currency,
  signDisplay: SignDisplay,
  units: ShortUnits,
): string | undefined {
  const size = Math.abs(value);
  const unit = [units.large, units.small].find(({ whole }) => size >= whole * 100);
  if (!unit) return undefined;
  // Tenths of the unit, in whole numbers: 1,250,002.30 is 1,250 tenths of 万
  const tenths = Math.trunc((size * 10) / (unit.whole * 100));
  const ones = Math.trunc(tenths / 10).toLocaleString(CURRENCY_INFO[currency].locale);
  const decimal = tenths % 10 === 0 ? "" : `.${tenths % 10}`;
  const sign = value < 0 ? "-" : signDisplay === "exceptZero" ? "+" : "";
  return `${sign}${CURRENCY_INFO[currency].symbol}${ones}${decimal}${unit.unit}`;
}

/** What a figure is shown as: which of its forms, and at which type size in px. */
export interface Fitted {
  readonly form: number;
  readonly size: number;
}

/**
 * Which form of a figure to show in the room it has, and at which size: the first form that fits
 * at some size from `max` down to `min`, as large as it fits, in steps of half a pixel. `widths`
 * are each form's widths at `max`; `fixed` is what does not grow with the type, such as the gaps
 * between parts. Where none fits even at `min`, the last form at `min`.
 */
export function fitFigure(
  widths: readonly number[],
  room: number,
  { max, min, fixed = 0 }: { readonly max: number; readonly min: number; readonly fixed?: number },
): Fitted {
  const space = room - fixed;
  for (const [form, width] of widths.entries()) {
    if (width <= space) return { form, size: max };
    const size = Math.floor(((max * space) / width) * 2) / 2;
    if (size >= min) return { form, size };
  }
  return { form: Math.max(0, widths.length - 1), size: min };
}

/** How a row with four option words lays out their block, and what its figure is shown as. */
export interface RowFit extends Fitted {
  /** The four words on one line; two by two where false */
  readonly inLine: boolean;
}

/**
 * Where a row has four option words: on one line wherever its figure is still shown whole in the
 * room that leaves it, at any size from `max` down to `min`; else two by two, and the figure
 * fitted to the room that leaves, from its whole form at `max` on, as `fitFigure` does. `rooms`
 * are the figure's room with the four on a line and two by two; `widths` each form's at `max`.
 */
export function fitRowFigure(
  widths: readonly number[],
  rooms: { readonly line: number; readonly square: number },
  sizes: { readonly max: number; readonly min: number },
): RowFit {
  // No figure, or its whole form fits beside the four on a line, at `min` if not larger
  const width = widths[0];
  if (width === undefined || width <= rooms.line) return { form: 0, size: sizes.max, inLine: true };
  const size = Math.floor(((sizes.max * rooms.line) / width) * 2) / 2;
  if (size >= sizes.min) return { form: 0, size, inLine: true };
  return { ...fitFigure(widths, rooms.square, sizes), inLine: false };
}
