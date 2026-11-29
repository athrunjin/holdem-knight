/** @vitest-environment jsdom */

import { cents, type PlayerGameView } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What the project answers each read with, and what the reads asked for. */
const world = vi.hoisted(() => ({
  pages: [] as unknown[][],
  error: null as unknown,
  throws: false,
  reads: [] as { table: string; columns: string; spaces: unknown; range: [number, number] }[],
  assignments: undefined as unknown,
}));

/** A query that records what it is asked for and answers with the next page. */
function query(table: string) {
  const asked = { table, columns: "", spaces: undefined as unknown };
  const chain = {
    select: (columns: string) => {
      asked.columns = columns;
      return chain;
    },
    in: (column: string, values: unknown) => {
      if (column === "organizer_id") asked.spaces = values;
      return chain;
    },
    order: () => chain,
    range: async (from: number, to: number) => {
      world.reads.push({ ...asked, range: [from, to] });
      if (world.throws) throw new TypeError("Failed to fetch");
      if (world.error) return { data: null, error: world.error, status: 500 };
      return { data: world.pages.shift() ?? [], error: null, status: 200 };
    },
  };
  return chain;
}

vi.mock("./supabase", () => ({ supabase: { from: query } }));
// The books are no part of these reads
vi.mock(".", () => ({
  booksInUse: () => ({ mode: "guest" }),
  useBooks: () => ({ status: "open" }),
}));
vi.mock("./session", () => ({ useSession: () => ({ status: "signed-in", userId: "u1" }) }));
vi.mock("./assignments", async (original) => ({
  ...(await original<typeof import("./assignments")>()),
  useMyAssignments: () => ({ data: world.assignments }),
}));

const { confirmedSpaces, playerGamesQuery, usePlayerGames } = await import("./player-games");

const copy = (space: string, gameId: string): PlayerGameView => ({
  gameId,
  organizerId: space,
  playerId: "record-1",
  basis: "b",
  startedAt: 0,
  day: "2026-11-21",
  settledAt: 1,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: 3,
  terms: {},
  difference: cents(0),
  result: {
    playerId: "record-1",
    boughtChips: 1000,
    cashedOutChips: 1200,
    chipNet: cents(20000),
    share: cents(0),
    insurance: cents(0),
    wage: cents(0),
    tableFee: cents(0),
    total: cents(20000),
  },
  plan: "fewest",
  transfers: [],
  record: [],
  charges: [],
});

const rowOf = (view: unknown) => ({ organizer_id: "space-a", data: view });

const fresh = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

let online = true;

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  world.pages = [];
  world.error = null;
  world.throws = false;
  world.reads = [];
  world.assignments = undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("playerGamesQuery", () => {
  it("reads the copies of the spaces given only, and keeps those that parse", async () => {
    const good = copy("space-a", "g1");
    world.pages = [[rowOf(good), rowOf({ ...copy("space-a", "g2"), result: "broken" })]];
    const copies = await fresh().fetchQuery(playerGamesQuery("u1", ["space-a", "space-b"]));
    expect(copies).toEqual([good]);
    expect(world.reads).toEqual([
      {
        table: "player_game_views",
        columns: "organizer_id, data",
        spaces: ["space-a", "space-b"],
        range: [0, 999],
      },
    ]);
  });

  it("reads page after page until one is short", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => rowOf(copy("space-a", `g${i}`)));
    world.pages = [full, [rowOf(copy("space-a", "last"))]];
    const copies = await fresh().fetchQuery(playerGamesQuery("u1", ["space-a"]));
    expect(copies).toHaveLength(1001);
    expect(world.reads.map(({ range }) => range)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("answers what it had, or not known, where the read gets no answer", async () => {
    const client = fresh();
    const options = playerGamesQuery("u1", ["space-a"]);
    world.error = { message: "boom" };
    expect(await client.fetchQuery(options)).toBeNull();

    world.error = null;
    world.pages = [[rowOf(copy("space-a", "g1"))]];
    const read = await client.fetchQuery({ ...options, staleTime: 0 });
    expect(read).toHaveLength(1);

    world.throws = true;
    expect(await client.fetchQuery({ ...options, staleTime: 0 })).toEqual(read);
    world.throws = false;
    online = false;
    const reads = world.reads.length;
    expect(await client.fetchQuery({ ...options, staleTime: 0 })).toEqual(read);
    // Offline, nothing is asked
    expect(world.reads).toHaveLength(reads);
  });

  it("is keyed under the assignments', so a change to one reads the copies again", () => {
    expect(playerGamesQuery("u1", ["a", "b"]).queryKey).toEqual([
      "assignments",
      "games",
      "u1",
      "a,b",
    ]);
  });
});

/** The client each hook reads through, set by each test before it renders. */
let client = fresh();

function Wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client }, children);
}

describe("usePlayerGames", () => {
  beforeEach(() => {
    client = fresh();
  });

  it("asks for nothing without a confirmed assignment", async () => {
    world.assignments = [
      { id: "1", spaceId: "space-a", status: "pending", hostName: "老王", recordName: "阿杰" },
    ];
    const { result } = renderHook(() => usePlayerGames(), { wrapper: Wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.data).toBeUndefined();
    expect(world.reads).toEqual([]);
  });

  it("reads the copies of the confirmed spaces, oldest assignment first", async () => {
    world.assignments = [
      { id: "1", spaceId: "space-a", status: "confirmed", hostName: "老王", recordName: "阿杰" },
      { id: "2", spaceId: "space-c", status: "pending", hostName: "小周", recordName: "阿杰" },
      { id: "3", spaceId: "space-b", status: "confirmed", hostName: "大刘", recordName: "阿杰" },
    ];
    world.pages = [[rowOf(copy("space-a", "g1"))]];
    const { result } = renderHook(() => usePlayerGames(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(world.reads.map(({ spaces }) => spaces)).toEqual([["space-a", "space-b"]]);
  });
});

describe("confirmedSpaces", () => {
  it("is empty while the assignments are not known", () => {
    expect(confirmedSpaces(undefined)).toEqual([]);
    expect(confirmedSpaces(null)).toEqual([]);
  });
});
