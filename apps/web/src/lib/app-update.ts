/**
 * Checking for a new version: asked by a tap on the settings' 版本更新 row, and when the app comes
 * back to the screen, at most once every ten minutes. Times are timestamps compared with now; no
 * interval runs (ADR 0001).
 */

/** How long a check runs before it says so, as a send does on the 同步 row */
export const CHECK_MOMENT = 600;
/** How long a check is waited for before it counts as failed */
export const CHECK_LIMIT = 10_000;
/** The least time between two checks when the app comes back to the screen */
export const RETURN_GAP = 10 * 60_000;

export const CHECKED_KEY = "app.update-checked-at";

/** Whether coming back to the app at `now` asks for a check, after one at `last` (if any). */
export function dueOnReturn(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= RETURN_GAP || now < last;
}

/** When a check last ran, as kept in this browser. */
export function readCheckedAt(): number | undefined {
  try {
    const stored = Number(localStorage.getItem(CHECKED_KEY));
    return Number.isFinite(stored) && stored > 0 ? stored : undefined;
  } catch {
    return undefined;
  }
}

export function storeCheckedAt(at: number) {
  try {
    localStorage.setItem(CHECKED_KEY, String(at));
  } catch {
    // Without storage the time is still held in memory until the page is left
  }
}
