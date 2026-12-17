/** @vitest-environment jsdom */
import "fake-indexeddb/auto";

/** What an exported backup holds, on the guest's own books rather than a stand-in. */
import type { Player } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const shared = vi.hoisted(() => [] as Blob[]);
vi.mock("@/lib/share", () => ({
  shareFile: async (file: Blob) => {
    shared.push(file);
  },
}));

import { GUEST_ORGANIZER_ID, repository } from "@/data";
import { createDexieRepository, createGuestDatabase } from "@/data/dexie-repository";
import { t } from "@/i18n";
import { BackupSection } from "./BackupSection";

afterEach(cleanup);

const player = (name: string): Player => ({
  id: name,
  organizerId: GUEST_ORGANIZER_ID,
  name,
  initials: name,
  createdAt: 1,
});

/** jsdom's blobs have no text() */
const textOf = (file: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(file);
  });

async function exported(): Promise<string[]> {
  shared.length = 0;
  fireEvent.click(screen.getByRole("button", { name: t.me.backup.export }));
  await waitFor(() => expect(shared).toHaveLength(1));
  const { players } = JSON.parse(await textOf(shared[0] as Blob)) as { players: Player[] };
  return players.map(({ name }) => name).sort();
}

it("holds what was written with the page open, here or in another tab", async () => {
  await repository.players.save(player("before"));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BackupSection account={false} />
    </QueryClientProvider>,
  );
  expect(await exported()).toEqual(["before"]);

  await repository.players.save(player("here"));
  await waitFor(async () => expect(await exported()).toEqual(["before", "here"]));

  // Another tab has its own connection to the same database
  const tab = createGuestDatabase();
  await createDexieRepository(tab, GUEST_ORGANIZER_ID).players.save(player("there"));
  tab.close();
  await waitFor(async () => expect(await exported()).toEqual(["before", "here", "there"]));
});
