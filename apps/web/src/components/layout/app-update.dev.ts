/**
 * States the dev server cannot reach on its own, for the visual review: it finds no real update.
 * Read only under `import.meta.env.DEV`, so the production build drops all of it.
 *
 * - `?update=checking|latest|available|offline|failed` on /me/settings forces the 版本更新 row's state.
 * - `?whats-new=1|many` opens the what's-new dialog with the running version, or with sample
 *   earlier versions under it.
 */
import { type Release, releases } from "@/lib/release-notes";
import type { UpdateState } from "./app-update";

const FORCED: readonly UpdateState[] = ["checking", "latest", "available", "offline", "failed"];

/** Sample earlier versions, which repeat the running version's notes so they are in the language in use */
const SAMPLE_VERSIONS = [
  "2026.11.30.2",
  "2026.11.30.1",
  "2026.11.28.1",
  "2026.11.27.3",
  "2026.11.27.2",
  "2026.11.27.1",
];

export function devUpdateState(search: string): UpdateState | undefined {
  const forced = new URLSearchParams(search).get("update");
  return FORCED.find((state) => state === forced);
}

export function devWhatsNew(search: string): readonly Release[] | undefined {
  const asked = new URLSearchParams(search).get("whats-new");
  if (asked !== "1" && asked !== "many") return undefined;
  const [running] = releases();
  if (!running) return undefined;
  return asked === "1"
    ? [running]
    : [running, ...SAMPLE_VERSIONS.map((version) => ({ version, notes: running.notes }))];
}
