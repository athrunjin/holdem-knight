import { type Cents, type GameSummary, INCOME_ITEMS, organizerResult } from "@holdem-knight/core";
import { t } from "@/i18n";
import { OPTION_MARKS } from "./GameOptions";

/**
 * What a settled game came to for the organizer, in the order a row spells it out: their own play,
 * the four items of income, and the differences that fell to them. Parts that are 0 are left out.
 */
export function revenueOf(summary: GameSummary) {
  const { total, parts: amounts } = organizerResult(summary);
  const parts: { key: string; label: string; className: string; amount: Cents }[] = [
    {
      key: "asPlayer",
      label: t.gamePages.list.chips,
      className: "text-muted",
      amount: amounts.asPlayer,
    },
    ...INCOME_ITEMS.map((item) => ({
      key: item,
      label: OPTION_MARKS[item].label,
      className: OPTION_MARKS[item].className,
      amount: amounts[item],
    })),
    {
      key: "shared",
      label: t.gamePages.list.shared,
      className: "text-muted",
      amount: amounts.shared,
    },
  ];
  return { total, parts: parts.filter(({ amount }) => amount !== 0) };
}
