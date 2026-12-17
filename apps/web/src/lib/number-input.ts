import { parseOdds, toDecimalString, tryParseMoney } from "@holdem-knight/core";
import { useState } from "react";

/** Money as typed, shown with two decimals once it is valid: 30 reads 30.00 and 36.5 reads 36.50. */
export function formatMoneyText(text: string) {
  const value = tryParseMoney(text);
  return value === null ? text : toDecimalString(value);
}

/** Odds as typed, shown with at least one decimal once valid: 30 reads 30.0 and 2.25 stays 2.25. */
export function formatOddsText(text: string) {
  const value = parseOdds(text);
  if (value === null) return text;
  const whole = Math.floor(value / 100);
  const fraction = value % 100;
  return fraction % 10 === 0
    ? `${whole}.${fraction / 10}`
    : `${whole}.${String(fraction).padStart(2, "0")}`;
}

/**
 * Selects what a tapped field holds, once the tap has placed the cursor, so typing replaces it.
 * Only while the field still has focus: select() also focuses a field, so two fields tapped in
 * quick succession would otherwise take focus back from each other without end.
 */
export function selectOnFocus(input: HTMLInputElement) {
  setTimeout(() => {
    if (document.activeElement === input) input.select();
  });
}

/**
 * A number with commas in it, written with a point alone. A comma is a decimal point, as a phone or
 * a person in much of Europe types it, unless three digits follow it as thousands do: 25,50 is
 * 25.50, while 1,200 is 1200. What reads as no one number comes out with more than one point or too
 * many decimals, and so is not valid, rather than as another amount.
 */
function withPoint(text: string) {
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(text)) return text.replaceAll(",", "");
  if (/^[1-9]\d{0,2}(\.\d{3})+,\d*$/.test(text)) {
    return text.replaceAll(".", "").replace(",", ".");
  }
  return text.replaceAll(",", ".");
}

/** The digits and marks of a number, with those of a Chinese keyboard as the plain ones. */
const numberMarks = (text: string) =>
  text
    .replaceAll("，", ",")
    .replace(/[。．]/g, ".")
    .replace(/[^\d.,]/g, "");

/**
 * What a number field lets through as it is typed: digits alone for a whole number, and digits
 * with a decimal point otherwise. No amount at setup is below 0, so a minus sign never gets in,
 * and neither do letters from a paste.
 */
export function numberTyped(text: string, wholeNumber: boolean) {
  return wholeNumber ? text.replace(/\D/g, "") : withPoint(numberMarks(text));
}

/**
 * The text of a number field while it is typed in. `onChange` gets the number as `numberTyped`
 * reads it at every key, and the field keeps a comma as typed until it is left: what it stands for
 * is only known by the digits after it, so 1,20 on the way to 1,200 cannot be rewritten yet.
 */
export function useNumberTyping(
  value: string,
  wholeNumber: boolean,
  onChange: (value: string) => void,
) {
  const [typed, setTyped] = useState<string>();
  return {
    /** What the field shows: a number with a comma being typed, or else `value` */
    text: typed ?? value,
    type(text: string) {
      const read = numberTyped(text, wholeNumber);
      const marks = numberMarks(text);
      setTyped(!wholeNumber && marks.includes(",") ? marks : undefined);
      onChange(read);
    },
    leave: () => setTyped(undefined),
  };
}
