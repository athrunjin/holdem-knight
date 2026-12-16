import {
  type Cents,
  type Charge,
  type ChargeWaiver,
  cents,
  type Game,
  type PlayerChargeStatus,
  sum,
} from "@holdem-knight/core";
import { t } from "@/i18n";
import { formatClock, formatSeatTime } from "@/lib/charges";
import { formatGameMoney } from "@/lib/currency";
import type { ResultLine } from "./ResultCards";

interface Waiving {
  /** While a save is under way. */
  readonly disabled: boolean;
  /** Once the game is settled: the boxes look locked, and `onWaive` gets the tap to say why. */
  readonly locked?: boolean;
  readonly onWaive: (key: ChargeWaiver, waived: boolean) => void;
  /** The player is still at the table, so a table fee not yet due says how long is left. */
  readonly live?: boolean;
  /** The player's time is paused: the time sat has stopped, and the line says so. */
  readonly paused?: boolean;
}

/**
 * The lines for what one player is charged, on their settlement card: the time sat, to the second,
 * and the time charged, then wages at each rate and the table fee, each with a box to let the
 * player off it. A table fee they sat too short for, have not sat long enough for yet, or do not owe
 * because the clock never started, shows with a dash. A paused player's time line says it is paused.
 */
export function chargeLines(
  game: Pick<Game, "currency" | "tableFee" | "wage">,
  statuses: readonly PlayerChargeStatus[],
  charges: readonly Charge[],
  playerId: string,
  { disabled, locked = false, onWaive, live = false, paused = false }: Waiving,
): ResultLine[] {
  const { currency, tableFee, wage } = game;
  const money = (value: number) => formatGameMoney(cents(value), currency);
  const status = statuses.find((s) => s.playerId === playerId);
  if (!status) return [];

  const billedMs = status.wageParts.reduce((all, part) => all + part.minutes, 0) * 60_000;
  const time: ResultLine = {
    key: "time",
    // The time sat stops while paused, as `core` counts it; the line says why
    label: t.game.chargeLines.atTheTable(
      formatClock(status.seatedMs),
      (paused ? t.game.chargeLines.paused : "") +
        (wage ? t.game.chargeLines.charged(formatSeatTime(billedMs)) : ""),
    ),
    tone: "charge",
    note: true,
  };
  const line = (charge: Charge, label: string): ResultLine => {
    const { kind, part, amount, waived } = charge;
    return {
      key: `${kind}-${part ?? ""}`,
      label,
      amount: cents(-amount),
      tone: "charge",
      group: kind === "wage" ? t.common.dealerWage : t.common.timeCharge,
      waiver: {
        waived,
        disabled,
        locked,
        onChange: (off) => onWaive(part ? { playerId, kind, part } : { playerId, kind }, off),
      },
    };
  };
  const own = charges.filter((c) => c.playerId === playerId);
  const wages = own
    .filter((c) => c.kind === "wage")
    .map((c) =>
      line(
        c,
        c.hourly === undefined || c.minutes === undefined
          ? t.common.dealerWage
          : t.game.chargeLines.dealerWageHr(money(c.hourly), formatSeatTime(c.minutes * 60_000)),
      ),
    );
  const fee = own.find((c) => c.kind === "table_fee");
  if (fee)
    return [time, ...wages, line(fee, t.game.chargeLines.timeChargePlayer(money(fee.amount)))];
  if (!tableFee) return [time, ...wages];
  // With no minimum, only a clock that never started leaves the fee out
  const short =
    tableFee.minMinutes === 0
      ? t.game.chargeLines.timeChargePlayerClockNotStarted(money(tableFee.amount))
      : live
        ? t.game.chargeLines.timeChargePlayerMinShort(
            money(tableFee.amount),
            Math.ceil(status.tableFeeShortMs / 60_000),
          )
        : t.game.chargeLines.timeChargePlayerUnderMin(money(tableFee.amount), tableFee.minMinutes);
  return [
    time,
    ...wages,
    { key: "table_fee", label: short, tone: "charge", group: t.common.timeCharge },
  ];
}

/**
 * What the organizer receives from the charges, on their card on both the game page and the
 * settlement page: wages, then the table fee as its price times how many pay it. A line with
 * nothing to receive shows a dash, so both always show.
 */
export function organizerIncomeLines(
  game: Pick<Game, "currency" | "tableFee">,
  charges: readonly Charge[],
  /** False when the charges go to someone else. */
  receives = true,
): ResultLine[] {
  const due = (kind: Charge["kind"]) =>
    receives ? charges.filter((c) => c.kind === kind && !c.waived) : [];
  const line = (group: string, label: string, list: readonly Charge[]): ResultLine => {
    const amount = sum(list.map((c) => c.amount));
    const shown = { key: group, label, group, tone: "charge" as const };
    return amount === 0 ? shown : { ...shown, amount };
  };
  const fees = due("table_fee");
  const price = game.tableFee && formatGameMoney(cents(game.tableFee.amount), game.currency);
  return [
    line(t.common.dealerWage, t.common.dealerWage, due("wage")),
    line(
      t.common.timeCharge,
      price ? t.game.chargeLines.timeChargePlayer2(price, fees.length) : t.common.timeCharge,
      fees,
    ),
  ];
}

/**
 * Someone's share of a split, as an amount: a player's on their card, and the organizer's, on the
 * settlement page and on a player's page of the game alike.
 */
export const splitLine = (key: string, label: string, share: number): ResultLine => ({
  key,
  label,
  amount: cents(share),
  tone: "adjustment",
  group: t.gamePages.settlement.share,
});

/**
 * The insurance result before any split, on the card of the one who takes it. Its share of a
 * split is a line of its own. None where it came to nothing.
 */
export function insuranceLines(beforeSplit: Cents): ResultLine[] {
  if (beforeSplit === 0) return [];
  return [
    {
      key: "insurance",
      label: t.common.insurance,
      amount: beforeSplit,
      tone: "adjustment",
      group: t.common.insurance,
    },
  ];
}

/**
 * A seat's share of a split, with the switch that has the seat take one. Off, it is struck
 * through with no amount (`share` missing), since the seat takes no share.
 */
export function seatShareLine(
  key: string,
  label: string,
  share: number | undefined,
  waiver: NonNullable<ResultLine["waiver"]>,
): ResultLine {
  const line =
    share === undefined
      ? { key, label, tone: "adjustment" as const, group: t.gamePages.settlement.share }
      : splitLine(key, label, share);
  return { ...line, waiver };
}
