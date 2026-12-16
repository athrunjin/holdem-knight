/** @vitest-environment jsdom */
import "fake-indexeddb/auto";

import {
  cents,
  type Game,
  type GameSummary,
  type LedgerEvent,
  ORGANIZER_COLLECTOR,
  type Repository,
  type TransferLine,
  transferReport,
} from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import Dexie from "dexie";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDexieRepository, createGuestDatabase } from "@/data/dexie-repository";

// The books in use, set to each test's own
const inUse = vi.hoisted(() => ({
  repository: {} as Record<string, unknown>,
  useSetAside: () => ({ blocked: new Set<string>() }),
}));
vi.mock("@/data", () => inUse);

const { useTransferDraft } = await import("./TransferRows");
const { currentSummaries } = await import("@/data/summaries");

const game = (id: string): Game => ({
  id,
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "settled",
  collectorId: ORGANIZER_COLLECTOR,
  createdAt: 1,
  settledAt: 5,
});

/** In each game a and b lose 100 each, and c wins them. */
const events = (gameId: string) =>
  (
    [
      ["a", 1000, 900],
      ["b", 1000, 900],
      ["c", 1000, 1200],
    ] as const
  ).flatMap(([playerId, bought, left]): LedgerEvent[] => {
    const meta = { organizerId: "me", gameId, playerId };
    return [
      { ...meta, id: `${gameId}-${playerId}-in`, occurredAt: 2, type: "buy_in", chips: bought },
      { ...meta, id: `${gameId}-${playerId}-out`, occurredAt: 3, type: "cash_out", chips: left },
    ];
  });

describe("confirming transfers", () => {
  let db: ReturnType<typeof createGuestDatabase>;
  let books: Repository;
  let games: Game[];
  let summaries: GameSummary[];

  beforeEach(async () => {
    db = createGuestDatabase(`transfers-${crypto.randomUUID()}`);
    books = createDexieRepository(db, "me");
    Object.assign(inUse.repository, books);
    games = [game("g1"), game("g2")];
    for (const each of games) {
      await books.games.save(each);
      await books.ledger.appendAll(events(each.id));
    }
    summaries = await currentSummaries(books);
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  /** The page as it was first read: nothing it was given is read again during a test. */
  function openDraft() {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return renderHook(() => useTransferDraft(), { wrapper });
  }
  const linesWith = (partyId: string): readonly TransferLine[] =>
    transferReport(summaries, { currency: "CNY", state: "open" }).parties.find(
      (party) => party.partyId === partyId,
    )?.lines ?? [];
  const done = async (id: string) =>
    ((await books.games.get(id))?.doneTransfers ?? []).map(({ from, to }) => `${from}>${to}`);

  it("keeps both marks when two people of one game are confirmed in a row", async () => {
    const { result } = openDraft();
    const [a] = linesWith("a").filter(({ gameId }) => gameId === "g1");
    const [b] = linesWith("b").filter(({ gameId }) => gameId === "g1");
    if (!a || !b) throw new Error("No transfers to confirm");
    act(() => {
      result.current.draft.onToggle(a);
      result.current.draft.onToggle(b);
    });
    act(() => {
      result.current.draft.onConfirm([a], "done");
      result.current.draft.onConfirm([b], "done");
    });
    await waitFor(async () =>
      expect((await done("g1")).toSorted()).toEqual(["a>organizer", "b>organizer"]),
    );
    await waitFor(() => expect(result.current.draft.leaving.size).toBe(0));
  });

  it("brings back every line once saved when one confirmation spans two games", async () => {
    const { result } = openDraft();
    const lines = linesWith("a");
    expect(lines.map(({ gameId }) => gameId).toSorted()).toEqual(["g1", "g2"]);
    act(() => {
      for (const line of lines) result.current.draft.onToggle(line);
    });
    act(() => result.current.draft.onConfirm(lines, "done"));
    await waitFor(async () => {
      expect(await done("g1")).toEqual(["a>organizer"]);
      expect(await done("g2")).toEqual(["a>organizer"]);
    });
    await waitFor(() => expect(result.current.draft.leaving.size).toBe(0));
  });

  it("brings a line back when its game cannot be saved", async () => {
    vi.spyOn(books.games, "save").mockRejectedValue(new Error("No space left"));
    Object.assign(inUse.repository, books);
    const { result } = openDraft();
    const lines = linesWith("a").slice(0, 1);
    act(() => {
      for (const line of lines) result.current.draft.onToggle(line);
    });
    act(() => result.current.draft.onConfirm(lines, "done"));
    expect(result.current.draft.leaving.size).toBe(1);
    await waitFor(() => expect(result.current.draft.leaving.size).toBe(0));
  });
});
