/** @vitest-environment jsdom */

/**
 * A game's pages opened by their address: nothing is drawn until the ledger and the names are
 * read, so no page says for a moment that nobody is at the table.
 */
import "fake-indexeddb/auto";
import { cents, type Game, type LedgerEvent, type Player, RULE_30 } from "@holdem-knight/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { currentOrganizerId, repository } from "@/data";
import { queryClient } from "@/data/query-client";
import { t } from "@/i18n";
import { routeTree } from "@/routeTree.gen";

// jsdom lays nothing out
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.scrollTo = () => {};
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;

const game: Game = {
  id: "g",
  organizerId: currentOrganizerId(),
  currency: "CNY",
  smallBlindChips: 50,
  bigBlindChips: 100,
  chipRatio: { chips: 10, amount: cents(100) },
  handChips: 10000,
  insurance: RULE_30,
  status: "open",
  createdAt: 1,
};
const players = ["王芳", "赵磊"].map(
  (name, index): Player => ({
    id: `p${index}`,
    organizerId: game.organizerId,
    name,
    initials: "",
    createdAt: 1,
  }),
);
const events = players.map(
  ({ id }, index): LedgerEvent => ({
    id: `e${index}`,
    organizerId: game.organizerId,
    gameId: game.id,
    type: "buy_in",
    playerId: id,
    chips: 10000,
    occurredAt: 2 + index,
  }),
);

beforeAll(async () => {
  await repository.games.save(game);
  for (const player of players) await repository.players.save(player);
  for (const event of events) await repository.ledger.append(event);
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
});

const SLOW = {
  ledger: () => vi.spyOn(repository.ledger, "listByGame"),
  players: () => vi.spyOn(repository.players, "list"),
};

describe.each(["/games/g", "/games/g/insurance"])("%s opened by its address", (path) => {
  it.each(["ledger", "players"] as const)(
    "draws nothing until the %s are read",
    async (slow) => {
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const spy = SLOW[slow]();
      const answer = slow === "ledger" ? events : players;
      spy.mockImplementation((async () => {
        await gate;
        return answer;
      }) as never);
      const router = createRouter({
        routeTree,
        context: { queryClient },
        history: createMemoryHistory({ initialEntries: [path] }),
      });
      // The page's own code is loaded first, which takes a while on a busy machine
      await router.load();
      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      await waitFor(() => expect(spy).toHaveBeenCalled(), { timeout: 10_000 });
      // Long enough for everything else to be read
      await new Promise((resolve) => setTimeout(resolve, 200));
      const main = () => document.querySelector("main")?.textContent ?? "";
      expect(main()).toBe("");
      release();
      await waitFor(() => expect(main()).toContain("王芳"), { timeout: 10_000 });
      expect(main()).not.toContain(t.game.ledgerPlayers.atTheTable2(0));
    },
    30_000,
  );
});
