/** @vitest-environment jsdom */

import {
  cents,
  type Game,
  gameSummary,
  type LedgerEvent,
  markTransfers,
  ORGANIZER_COLLECTOR,
  type PlayerGameView,
  playerGameViews,
} from "@holdem-knight/core";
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
  books: { mode: "guest" } as { mode: string; organizerId?: string },
  kept: undefined as { spaceId: string } | undefined,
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
  booksInUse: () => world.books,
  useBooks: () => ({ status: "open" }),
}));
vi.mock("./session", () => ({
  useSession: () => ({ status: "signed-in", userId: "u1" }),
  keptAccount: () => world.kept,
}));
vi.mock("./assignments", async (original) => ({
  ...(await original<typeof import("./assignments")>()),
  useMyAssignments: () => ({ data: world.assignments }),
}));

const {
  COPY_LIMITS,
  confirmedSpaces,
  parsedCopies,
  playerGamesQuery,
  usePlayerGames,
  withinLimits,
} = await import("./player-games");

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

const rowOf = (view: PlayerGameView) => ({
  organizer_id: view.organizerId,
  game_id: view.gameId,
  player_id: view.playerId,
  data: view,
});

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
  world.books = { mode: "guest" };
  world.kept = undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("playerGamesQuery", () => {
  it("reads the copies of the spaces given only, and keeps those that parse", async () => {
    const good = copy("space-a", "g1");
    world.pages = [
      [
        rowOf(good),
        { ...rowOf(copy("space-a", "g2")), data: { ...copy("space-a", "g2"), result: "broken" } },
      ],
    ];
    const copies = await fresh().fetchQuery(playerGamesQuery("u1", ["space-a", "space-b"]));
    expect(copies).toEqual([good]);
    expect(world.reads).toEqual([
      {
        table: "player_game_views",
        columns: "organizer_id, game_id, player_id, data",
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

describe("what is taken in of the copies read", () => {
  it("leaves out a row whose copy is filed under other IDs than its own", async () => {
    const good = copy("space-a", "g1");
    world.pages = [
      [
        rowOf(good),
        { ...rowOf(copy("space-a", "g2")), game_id: "g3" },
        { ...rowOf(copy("space-a", "g4")), player_id: "someone-else" },
        { ...rowOf(copy("space-b", "g5")), organizer_id: "space-a" },
      ],
    ];
    expect(await fresh().fetchQuery(playerGamesQuery("u1", ["space-a", "space-b"]))).toEqual([
      good,
    ]);
  });

  it("leaves out a row of a space not asked for", () => {
    const other = copy("space-z", "g1");
    expect(parsedCopies([rowOf(copy("space-a", "g1")), rowOf(other)], ["space-a"])).toEqual([
      copy("space-a", "g1"),
    ]);
  });

  it("leaves out a copy over any limit, and keeps the rest", () => {
    const entry = { id: "e", kind: "buy_in" as const, chips: 1000, occurredAt: 1 };
    const over = [
      {
        ...copy("space-a", "r"),
        record: Array.from({ length: COPY_LIMITS.record + 1 }, (_, i) => ({
          ...entry,
          id: `e${i}`,
        })),
      },
      {
        ...copy("space-a", "c"),
        charges: Array.from({ length: COPY_LIMITS.charges + 1 }, () => ({
          kind: "table_fee" as const,
          amount: cents(100),
          waived: false,
        })),
      },
      { ...copy("space-a", "n"), name: "长".repeat(COPY_LIMITS.text + 1) },
      {
        ...copy("space-a", "t"),
        transfers: Array.from({ length: COPY_LIMITS.transfers + 1 }, () => ({
          direction: "pay" as const,
          amount: cents(100),
          with: "organizer" as const,
          done: false,
        })),
      },
    ];
    const within = { ...copy("space-a", "ok"), name: "长".repeat(COPY_LIMITS.text) };
    expect(withinLimits(within)).toBe(true);
    for (const copied of over) expect(withinLimits(copied)).toBe(false);
    expect(parsedCopies([...over, within].map(rowOf), ["space-a"])).toEqual([within]);
  });

  it("stops reading at the limit of rows", async () => {
    const page = (n: number) =>
      Array.from({ length: 1000 }, (_, i) => rowOf(copy("space-a", `p${n}-${i}`)));
    world.pages = Array.from({ length: 6 }, (_, n) => page(n));
    const copies = await fresh().fetchQuery(playerGamesQuery("u1", ["space-a"]));
    expect(copies).toHaveLength(COPY_LIMITS.rows);
    expect(world.reads.at(-1)?.range).toEqual([4000, 4999]);
  });
});

describe("a game whose transfers are marked as made", () => {
  it("is still read by every player in it, whoever collects", () => {
    const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
    const events = ids.flatMap((playerId, i): LedgerEvent[] => {
      const base = { organizerId: "space-a", gameId: "g1", playerId, occurredAt: i };
      return [
        { ...base, id: crypto.randomUUID(), type: "buy_in", chips: 1000 },
        { ...base, id: crypto.randomUUID(), type: "cash_out", chips: i % 2 === 0 ? 1500 : 500 },
      ];
    });
    const names = new Map(ids.map((id, i) => [id, `P${i}`]));
    const context = { clock: { now: 100, minuteOfDay: () => 0 }, day: "2026-11-21" };
    for (const collectorId of [ORGANIZER_COLLECTOR, ids[0] as string]) {
      const game: Game = {
        id: "g1",
        organizerId: "space-a",
        currency: "CNY",
        smallBlindChips: 5,
        bigBlindChips: 10,
        chipRatio: { chips: 1, amount: cents(100) },
        status: "settled",
        createdAt: 0,
        settledAt: 100,
        collectorId,
      };
      const { transfers } = gameSummary(game, events, context);
      for (let marked = 0; marked <= transfers.length; marked++) {
        const settled = markTransfers(game, transfers.slice(0, marked), true, 100);
        const summary = gameSummary(settled, events, context);
        const views = playerGameViews(settled, summary, { events, clock: context.clock }, names);
        expect(parsedCopies(views.map(rowOf), ["space-a"])).toEqual(views);
        expect(views).toHaveLength(ids.length);
      }
    }
  });
});

describe("the account's own space", () => {
  const confirmedIn = (...spaces: string[]) =>
    spaces.map((spaceId, i) => ({
      id: String(i),
      spaceId,
      status: "confirmed",
      hostName: "老王",
      recordName: "阿杰",
    }));

  it("is never read, as the space of the books in use", async () => {
    world.books = { mode: "account", organizerId: "own" };
    world.assignments = confirmedIn("own", "space-a");
    world.pages = [[rowOf(copy("space-a", "g1"))]];
    const { result } = renderHook(() => usePlayerGames(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(world.reads.map(({ spaces }) => spaces)).toEqual([["space-a"]]);
  });

  it("is never read, as the space kept for the account, with no books of its own open", async () => {
    world.kept = { spaceId: "own" };
    world.assignments = confirmedIn("own");
    const { result } = renderHook(() => usePlayerGames(), { wrapper: Wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.data).toBeUndefined();
    expect(world.reads).toEqual([]);
  });
});

describe("confirmedSpaces", () => {
  it("is empty while the assignments are not known", () => {
    expect(confirmedSpaces(undefined, new Set())).toEqual([]);
    expect(confirmedSpaces(null, new Set())).toEqual([]);
  });

  it("never names one of the account's own spaces", () => {
    const assignments = [
      { spaceId: "own", status: "confirmed" },
      { spaceId: "space-a", status: "confirmed" },
    ];
    expect(confirmedSpaces(assignments, new Set(["own"]))).toEqual(["space-a"]);
  });
});
