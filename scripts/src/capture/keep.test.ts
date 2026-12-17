import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { keepShots } from "./keep";

let root: string;
let shots: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "capture-"));
  shots = join(root, "screenshots");
  mkdirSync(shots);
  writeFileSync(join(shots, "before-a-games-360.png"), "old");
  writeFileSync(join(shots, "before-a-me-360.png"), "old");
  writeFileSync(join(shots, "after-a-games-360.png"), "after");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const read = (name: string) => readFileSync(join(shots, name), "utf8");

describe("keepShots", () => {
  it("puts a finished run's screenshots in place of the last run's", async () => {
    await keepShots(shots, async (dir) => {
      writeFileSync(join(dir, "before-a-games-360.png"), "new");
      // The last run's stay while this one is under way
      expect(read("before-a-games-360.png")).toBe("old");
    });
    expect(readdirSync(shots).sort()).toEqual(["after-a-games-360.png", "before-a-games-360.png"]);
    expect(read("before-a-games-360.png")).toBe("new");
  });

  it("leaves screenshots taken by hand, which it did not name", async () => {
    writeFileSync(join(shots, "before-cover-custom-393.png"), "by hand");
    await keepShots(shots, async () => undefined);
    expect(readdirSync(shots).sort()).toEqual([
      "after-a-games-360.png",
      "before-cover-custom-393.png",
    ]);
  });

  it("keeps the last run's when this one fails", async () => {
    const failed = keepShots(shots, async (dir) => {
      writeFileSync(join(dir, "before-a-games-360.png"), "new");
      throw new Error("Chrome did not start");
    });
    await expect(failed).rejects.toThrow("Chrome did not start");
    expect(readdirSync(shots).sort()).toEqual([
      "after-a-games-360.png",
      "before-a-games-360.png",
      "before-a-me-360.png",
    ]);
    expect(read("before-a-games-360.png")).toBe("old");
  });

  it("makes the folder for a first run", async () => {
    const first = join(root, "new", "screenshots");
    const taken = await keepShots(first, async (dir) => {
      writeFileSync(join(dir, "before-c-me-393.png"), "new");
      return 1;
    });
    expect(taken).toBe(1);
    expect(readdirSync(first)).toEqual(["before-c-me-393.png"]);
  });
});
