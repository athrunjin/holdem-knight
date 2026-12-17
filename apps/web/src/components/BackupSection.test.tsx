/** @vitest-environment jsdom */

/** What a restore says it did, in the settings page's data card. */
import type { BackupData, RestoreResult } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

const EMPTY: BackupData = {
  games: [],
  players: [],
  ledgerEvents: [],
  insuranceRules: [],
  insuranceHands: [],
  gameConfigs: [],
  oddsTables: [],
  chargeRules: [],
};

const restore = vi.fn<(data: BackupData) => Promise<RestoreResult>>();
vi.mock("@/data", () => ({
  repository: { backup: { restore: (data: BackupData) => restore(data) } },
  useBackupAhead: () => async () => EMPTY,
  useSetAside: () => ({ any: false }),
}));

const { BackupSection } = await import("./BackupSection");

afterEach(cleanup);
beforeEach(() => {
  restore.mockReset();
});

const player = { id: "p", organizerId: "guest", name: "老王", initials: "lw", createdAt: 1 };
const loose = (id: string) => ({
  id,
  organizerId: "guest",
  gameId: "gone",
  occurredAt: 1,
  type: "buy_in",
  playerId: "p",
  chips: 100,
});

/** Restores a file with these events, as it comes from a device, and gives what is said of it */
async function said(ledgerEvents: readonly unknown[], result: RestoreResult) {
  restore.mockResolvedValue(result);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BackupSection account={false} />
    </QueryClientProvider>,
  );
  const file = { ...EMPTY, format: "holdem-backup", version: 17, players: [player], ledgerEvents };
  fireEvent.change(screen.getByLabelText(t.me.backup.chooseFile), {
    target: { files: [new File([JSON.stringify(file)], "backup.json")] },
  });
  return (await screen.findByRole("status")).textContent;
}

describe("restoring a backup", () => {
  const text = t.me.backup;

  it("says how many loose records were left out, and restores the rest", async () => {
    const what = await said([loose("a"), loose("b")], { added: 1, skipped: 0 });
    expect(what).toBe(text.restored(1) + text.leftOut(2));
    expect(restore).toHaveBeenCalledWith({ ...EMPTY, players: [player] });
  });

  it("says it after the records skipped", async () => {
    const what = await said([loose("a")], { added: 0, skipped: 1 });
    expect(what).toBe(text.restoredSkippingGuest(0, 1) + text.leftOut(1));
  });

  it("says nothing of them where there are none", async () => {
    expect(await said([], { added: 1, skipped: 0 })).toBe(text.restored(1));
  });
});
