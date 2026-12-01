/**
 * Showing what a version changed once after an update (ADR 0059). The last version the dialog was
 * seen for, or the one first installed, is kept in this browser.
 */

export const SEEN_KEY = "app.seen-version";

/** Pages a person reaches before the app is theirs to use: nothing is shown over them. */
export const NOT_OVER = new Set([
  "/me/sign-in",
  "/me/sign-up",
  "/me/verify",
  "/me/reset",
  "/me/new-password",
]);

/**
 * What a load does: shows the dialog, keeps the running version without a word, or does nothing
 * and leaves it to the next load.
 */
export type OnLoad = "show" | "store" | "nothing";

export interface LoadFacts {
  /** The version kept: `null` where none is, `undefined` where the browser has no storage */
  readonly stored: string | null | undefined;
  readonly running: string;
  /** Whether the running version has notes to show */
  readonly hasNotes: boolean;
  /** A sign-in page, the books not open, or another dialog open: nothing is shown or kept */
  readonly blocked: boolean;
}

/**
 * Once after an update the dialog opens, and the running version is kept as it closes. A first
 * install shows nothing and keeps the version at once. Without storage it is never shown, as there
 * would be no way to show it only once.
 */
export function whatsNewOnLoad({ stored, running, hasNotes, blocked }: LoadFacts): OnLoad {
  if (stored === undefined || blocked) return "nothing";
  if (stored === running) return "nothing";
  if (stored === null || !hasNotes) return "store";
  return "show";
}

/** The version kept, `null` where none is, or `undefined` where there is no storage. */
export function readSeen(): string | null | undefined {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return undefined;
  }
}

export function storeSeen(version: string) {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // Without storage the dialog is never shown, so there is nothing to keep
  }
}
