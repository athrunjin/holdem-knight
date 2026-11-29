import { cents, INSURANCE_PLAYER_ID, type PlayerGameView } from "@holdem-knight/core";
import {
  chargeLines,
  insuranceLines,
  seatShareLine,
  splitLine,
} from "@/components/game/chargeLines";
import type { ResultLine } from "@/components/game/ResultCards";
import { t } from "@/i18n";

/** Does nothing: a player reads their charges, and lets no one off them. */
const IGNORE = () => undefined;

/**
 * The lines of the player's card, by the settlement page's own builders, from what the copy holds:
 * the charges, then the share of a split, then the insurance and its share of a split.
 */
export function copyLines(copy: PlayerGameView): ResultLine[] {
  const { playerId, terms, result, currency } = copy;
  const charges = chargeLines(
    {
      currency,
      ...(terms.tableFee && { tableFee: terms.tableFee }),
      ...(terms.wage && { wage: terms.wage }),
    },
    copy.chargeStatus ? [{ ...copy.chargeStatus, playerId }] : [],
    (copy.charges ?? []).map((charge) => ({ ...charge, playerId })),
    playerId,
    // Each switch in its state, and none of them can be switched
    { disabled: true, onWaive: IGNORE },
  );
  const split =
    result.share === 0
      ? []
      : [splitLine("split", t.gamePages.settlement.splitTheDifference, result.share)];
  const insurance = copy.insurance
    ? [
        ...insuranceLines(copy.insurance.beforeSplit),
        ...(copy.insurance.share === 0
          ? []
          : [
              seatShareLine(
                `split-${INSURANCE_PLAYER_ID}`,
                t.gamePages.settlement.splitTheDifferenceInsurance,
                copy.insurance.share,
                { waived: false, disabled: true, onChange: IGNORE },
              ),
            ]),
      ]
    : [];
  return [...charges, ...split, ...insurance];
}

/**
 * For a copy written without its lines: one line for each figure of the row that is not zero, from
 * the row alone, with no switch.
 */
export function rowLines({ result }: PlayerGameView): ResultLine[] {
  const lines: ResultLine[] = [
    {
      key: "wage",
      label: t.common.dealerWage,
      amount: cents(-result.wage),
      tone: "charge",
      group: t.common.dealerWage,
    },
    {
      key: "table_fee",
      label: t.common.timeCharge,
      amount: cents(-result.tableFee),
      tone: "charge",
      group: t.common.timeCharge,
    },
    splitLine("split", t.gamePages.settlement.splitTheDifference, result.share),
    ...insuranceLines(result.insurance),
  ];
  return lines.filter((line) => line.amount !== undefined && line.amount !== 0);
}
