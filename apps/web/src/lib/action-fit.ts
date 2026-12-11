/**
 * How much of their words the buttons on a seated player's 合计 line have room for: both whole,
 * the pause button's short word (暂停, 继续), or the settle button's short label as well. Both
 * buttons always show a word; neither drops to its icon alone (the organizer's decision of
 * 2026-12-11).
 */
export const ACTION_FITS = ["full", "short", "shortBoth"] as const;
export type ActionFit = (typeof ACTION_FITS)[number];

/**
 * The step to show after measuring the line: one step shorter when the buttons are wider than the
 * room, keeping the width they took; one step back when the room holds what the longer words
 * needed. A step never measured is never taken back.
 */
export function nextActionFit(
  fit: number,
  width: number,
  room: number,
  needed: readonly number[],
): { fit: number; needed: number[] } {
  if (width > room && fit < ACTION_FITS.length - 1) {
    const next = [...needed];
    next[fit] = width;
    return { fit: fit + 1, needed: next };
  }
  if (fit > 0 && room >= (needed[fit - 1] ?? Number.POSITIVE_INFINITY)) {
    return { fit: fit - 1, needed: [...needed] };
  }
  return { fit, needed: [...needed] };
}
