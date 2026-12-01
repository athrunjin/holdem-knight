import { t } from "@/i18n";

/** A version and what it changed, in plain sentences. */
export interface Release {
  readonly version: string;
  readonly notes: readonly string[];
}

/** A version is the day it was released and a digit for each release that day, as 2026.12.02.1 */
const VERSION = /^(\d{4})\.(\d{2})\.(\d{2})\.([1-9]\d*)$/;

/** Whether a text is a version (ADR 0059): `YYYY.MM.DD.N`, a real date and `N` of 1 or more. */
export function isVersion(text: string): boolean {
  const match = VERSION.exec(text);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** The versions of a catalog's release notes as a list, in the catalog's order: newest first. */
export function releasesOf(catalog: Readonly<Record<string, readonly string[]>>): Release[] {
  return Object.entries(catalog).map(([version, notes]) => ({ version, notes }));
}

/** Every version's notes in the language in use, newest first. */
export function releases(): Release[] {
  return releasesOf(t.releases);
}

/** The running version's notes, where it has any. */
export function runningRelease(): Release | undefined {
  return releases().find((release) => release.version === __APP_VERSION__);
}
