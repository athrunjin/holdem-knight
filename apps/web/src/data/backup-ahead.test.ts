import "fake-indexeddb/auto";

import type { BackupData, Player } from "@holdem-knight/core";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAccountDatabase } from "./account-database";
import { createAccountRepository } from "./account-repository";
import { watchBackup } from "./backup-ahead";
import { createDexieRepository, createGuestDatabase } from "./dexie-repository";
import { createFakeServer } from "./fake-remote";
import { createSync, memoryLock } from "./sync";

const opened: Dexie[] = [];
const stops: (() => void)[] = [];

afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const player = (organizerId: string, id: string): Player => ({
  id,
  organizerId,
  name: id,
  initials: id,
  createdAt: 1,
});

function guestBooks(name = `test-ahead-${crypto.randomUUID()}`) {
  const db = createGuestDatabase(name);
  opened.push(db);
  return { name, repository: createDexieRepository(db, "guest") };
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 50));

/** Watches the books, read once or twice as their database opens, and gives what a tap would get */
async function watched(books: Parameters<typeof watchBackup>[0]) {
  let latest: Promise<BackupData> | undefined;
  const reading = vi.fn((read: Promise<BackupData>) => {
    latest = read;
  });
  const stop = watchBackup(books, reading);
  stops.push(stop);
  await vi.waitFor(() => expect(reading).toHaveBeenCalled());
  await pause();
  const ids = async () => (await latest)?.players.map(({ id }) => id);
  return { reading, stop, ids };
}

describe("the books read ahead of an export", () => {
  it("are read, and read again as a record is written", async () => {
    const { repository } = guestBooks();
    await repository.players.save(player("guest", "a"));
    const ahead = await watched(repository);
    expect(await ahead.ids()).toEqual(["a"]);

    await repository.players.save(player("guest", "b"));
    await vi.waitFor(async () => expect(await ahead.ids()).toEqual(["a", "b"]));
  });

  it("are read again as another connection writes, as another tab does", async () => {
    const { name, repository } = guestBooks();
    const ahead = await watched(repository);
    expect(await ahead.ids()).toEqual([]);

    await guestBooks(name).repository.players.save(player("guest", "there"));
    await vi.waitFor(async () => expect(await ahead.ids()).toEqual(["there"]));
  });

  it("are read again as a pull brings another device's records", async () => {
    const db = createAccountDatabase("me", `test-ahead-${crypto.randomUUID()}`);
    opened.push(db);
    const server = createFakeServer("me");
    const sync = createSync({ db, remote: server, lock: memoryLock(), lockName: db.name });
    const repository = createAccountRepository(db, "me", {
      changed: () => undefined,
      restore: (data) => server.restore(data),
    });
    const ahead = await watched(repository);
    expect(await ahead.ids()).toEqual([]);

    server.put("players", player("me", "theirs"));
    await sync.pull();
    await vi.waitFor(async () => expect(await ahead.ids()).toEqual(["theirs"]));
  });

  it("give every read to whoever waits for it, though changes keep coming", async () => {
    const { repository } = guestBooks();
    const reads: Promise<BackupData>[] = [];
    stops.push(watchBackup(repository, (read) => reads.push(read)));
    await vi.waitFor(() => expect(reads).not.toHaveLength(0));
    for (let i = 0; i < 20; i++) await repository.players.save(player("guest", `p${i}`));

    await vi.waitFor(async () => expect((await reads.at(-1))?.players).toHaveLength(20));
    expect(reads.length).toBeGreaterThan(2);
    const settled = await Promise.allSettled(reads);
    expect(settled.filter(({ status }) => status === "rejected")).toEqual([]);
  });

  it("are not read again with nothing changed, nor once no longer watched", async () => {
    const { repository } = guestBooks();
    const ahead = await watched(repository);
    const before = ahead.reading.mock.calls.length;
    await pause();
    expect(ahead.reading).toHaveBeenCalledTimes(before);
    ahead.stop();

    await repository.players.save(player("guest", "late"));
    await pause();
    expect(ahead.reading).toHaveBeenCalledTimes(before);
  });

  it("hand over a read that fails, for the export to tell of", async () => {
    const reading = vi.fn();
    stops.push(
      watchBackup(
        { backup: { exportAll: () => Promise.reject(new Error("no")), restore: vi.fn() } },
        reading,
      ),
    );
    await vi.waitFor(() => expect(reading).toHaveBeenCalled());
    await expect(reading.mock.calls[0]?.[0]).rejects.toThrow("no");
  });
});
