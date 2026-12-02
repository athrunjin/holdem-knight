/** @vitest-environment jsdom */
import "fake-indexeddb/auto";

import { cents, type Game, type Repository } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import Dexie from "dexie";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDexieRepository, createGuestDatabase } from "./dexie-repository";

// The books in use, set to each test's own
const inUse = vi.hoisted(() => ({ repository: {} as Record<string, unknown> }));
vi.mock(".", () => inUse);

const { deleteStoredGame, useDeleteGame } = await import("./games");

const settled: Game = {
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  status: "settled",
  createdAt: 1,
  settledAt: 2,
  allReceived: true,
  doneTransfers: [{ from: "a", to: "b", amount: cents(500), doneAt: 3 }],
};

describe("deleting a game", () => {
  let db: ReturnType<typeof createGuestDatabase>;
  let books: Repository;

  beforeEach(async () => {
    db = createGuestDatabase(`games-${crypto.randomUUID()}`);
    books = createDexieRepository(db, "me");
    Object.assign(inUse.repository, books);
    await books.games.save(settled);
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it("deletes the game as it is stored, with the status it had", async () => {
    await deleteStoredGame("g", 9, books);
    expect(await books.games.get("g")).toEqual({
      ...settled,
      status: "deleted",
      deleted: { at: 9, from: "settled" },
    });
  });

  it("writes nothing for a game not there or already deleted, and still removes the rest", async () => {
    await deleteStoredGame("g", 9, books);
    const save = vi.spyOn(books.games, "save");
    const removeViews = vi.spyOn(books.playerViews, "remove");

    await deleteStoredGame("g", 20, books);
    await deleteStoredGame("none", 20, books);

    expect(save).not.toHaveBeenCalled();
    expect((await books.games.get("g"))?.deleted).toEqual({ at: 9, from: "settled" });
    expect(removeViews).toHaveBeenCalledTimes(2);
  });

  it("removes the players' copies when the summary cannot be removed", async () => {
    vi.spyOn(books.gameSummaries, "remove").mockRejectedValueOnce(new Error("No connection"));
    const removeViews = vi.spyOn(books.playerViews, "remove");

    await expect(deleteStoredGame("g", 9, books)).resolves.toBeUndefined();

    expect(removeViews).toHaveBeenCalledWith("g");
    expect((await books.games.get("g"))?.status).toBe("deleted");
  });

  it("is written all the same when the players' copies cannot be removed", async () => {
    vi.spyOn(books.playerViews, "remove").mockRejectedValueOnce(new Error("No connection"));
    await expect(deleteStoredGame("g", 9, books)).resolves.toBeUndefined();
    expect((await books.games.get("g"))?.status).toBe("deleted");
  });

  it("deletes from the stored game whatever copy the page hands it", async () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteGame(), { wrapper });
    const stale: Game = { ...settled, status: "settling" };
    delete (stale as { settledAt?: number }).settledAt;

    await act(() => result.current.mutateAsync(stale));

    const stored = await books.games.get("g");
    expect(stored).toMatchObject({ status: "deleted", settledAt: 2, allReceived: true });
    expect(stored?.deleted?.from).toBe("settled");
    expect(stored?.doneTransfers).toEqual(settled.doneTransfers);
  });

  it("lets a page about the game be left before the books are read again", async () => {
    const queryClient = new QueryClient();
    const order: string[] = [];
    vi.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      order.push("read again");
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const beforeRefresh = vi.fn(async () => {
      order.push("left");
    });
    const { result } = renderHook(() => useDeleteGame({ beforeRefresh }), { wrapper });

    await act(() => result.current.mutateAsync(settled));

    expect(order[0]).toBe("left");
    expect(order.slice(1)).toEqual(["read again", "read again", "read again"]);
  });

  it("reads the books again even when leaving the page fails", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const beforeRefresh = () => {
      throw new Error("Navigation refused");
    };
    const { result } = renderHook(() => useDeleteGame({ beforeRefresh }), { wrapper });

    await act(() => result.current.mutateAsync(settled));

    expect(invalidate).toHaveBeenCalledTimes(3);
    expect((await books.games.get("g"))?.status).toBe("deleted");
  });
});
