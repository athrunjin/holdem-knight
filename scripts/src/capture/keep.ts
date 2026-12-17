/** Puts a capture's screenshots in place of the last one's, once all of them are taken. */
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

/** As the capture names its own, `before-<who>-<page>-<width>.png`: any other was taken by hand. */
const isShot = (name: string) => /^before-[ac]-.+-\d+\.png$/.test(name);

/**
 * Runs `take` with an empty folder to write its screenshots to. When it is done they replace every
 * one of a capture's in `shots`, so none is left from pages or widths taken before; when it fails,
 * `shots` is as it was.
 */
export async function keepShots<T>(shots: string, take: (dir: string) => Promise<T>): Promise<T> {
  mkdirSync(shots, { recursive: true });
  const dir = mkdtempSync(join(shots, ".before-"));
  try {
    const taken = await take(dir);
    for (const old of readdirSync(shots).filter(isShot)) rmSync(join(shots, old));
    for (const shot of readdirSync(dir)) renameSync(join(dir, shot), join(shots, shot));
    return taken;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
