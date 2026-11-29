/** @vitest-environment jsdom */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OnlineOnlyError } from "./sync";

/** What the project answers each call with, and the books in use, which each test sets. */
const world = vi.hoisted(() => ({
  answer: { data: null as unknown, error: null as unknown, status: 200 } as {
    data: unknown;
    error: unknown;
    status: number;
  },
  throws: false,
  calls: [] as { fn: string; args: unknown }[],
  books: {
    mode: "account" as "account" | "guest",
    organizerId: "space-1",
    sync: undefined as { online: (step: () => Promise<unknown>) => Promise<unknown> } | undefined,
  },
}));

vi.mock("./supabase", () => ({
  supabase: {
    rpc: async (fn: string, args: unknown) => {
      world.calls.push({ fn, args });
      if (world.throws) throw new TypeError("Failed to fetch");
      return world.answer;
    },
  },
}));

vi.mock(".", () => ({
  booksInUse: () => world.books,
  useBooks: () => ({ status: "open", key: "account:space-1", mode: world.books.mode }),
}));

vi.mock("./session", () => ({ useSession: () => ({ status: "signed-in", userId: "u1" }) }));

const {
  assignRecord,
  cancelAssignment,
  confirmAssignment,
  declineAssignment,
  failureOf,
  leaveRecord,
  lookupAccount,
  myAssignmentsQuery,
  spaceAssignmentsKey,
  spaceAssignmentsQuery,
  useSpaceAssignments,
  withdrawAssignment,
} = await import("./assignments");

const answer = (data: unknown) => {
  world.answer = { data, error: null, status: 200 };
};
const failing = (error: unknown, status: number) => {
  world.answer = { data: null, error, status };
};
const passThrough = { online: (step: () => Promise<unknown>) => step() };

let online = true;

beforeEach(() => {
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  world.throws = false;
  world.calls = [];
  world.books = { mode: "account", organizerId: "space-1", sync: passThrough };
  answer(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a failed call", () => {
  it("is the network with no status, unavailable for a missing function, else unknown", () => {
    expect(failureOf({}, 0)).toBe("network");
    expect(failureOf({ code: "PGRST202" }, 404)).toBe("unavailable");
    expect(failureOf({ code: "PGRST202" }, 400)).toBe("unavailable");
    expect(failureOf({ code: "42501" }, 403)).toBe("unknown");
    expect(failureOf({ code: "P0001" }, 400)).toBe("unknown");
  });

  it("maps the same for every function, and a thrown request to the network", async () => {
    failing({ code: "PGRST202", message: "Could not find the function" }, 404);
    expect(await withdrawAssignment("a1")).toBe("unavailable");
    expect(await confirmAssignment("a1")).toBe("unavailable");
    expect(await lookupAccount("7F3A9C21")).toEqual({ status: "unavailable" });
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "unavailable" });
    failing({ message: "fetch failed" }, 0);
    expect(await cancelAssignment("a1")).toBe("network");
    failing({ code: "42501" }, 403);
    expect(await declineAssignment("a1")).toBe("unknown");
    world.throws = true;
    expect(await leaveRecord("a1")).toBe("network");
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "network" });
  });

  it("is offline, with nothing sent, when the browser has no connection", async () => {
    online = false;
    expect(await confirmAssignment("a1")).toBe("offline");
    expect(await lookupAccount("7F3A9C21")).toEqual({ status: "offline" });
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "offline" });
    expect(world.calls).toEqual([]);
  });

  it("is unknown for an answer the function does not give", async () => {
    answer("something-else");
    expect(await confirmAssignment("a1")).toBe("unknown");
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "unknown" });
  });
});

describe("assigning a record", () => {
  it("calls with the space of the books in use, and gives each outcome", async () => {
    for (const outcome of [
      "assigned",
      "closed",
      "own-record",
      "no-record",
      "no-account",
      "own",
      "record-taken",
      "account-taken",
    ]) {
      answer(outcome);
      expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: outcome });
    }
    expect(world.calls[0]).toEqual({
      fn: "assign_record",
      args: { space: "space-1", record: "p1", code: "7F3A9C21" },
    });
  });

  it("runs as a step that has to reach the account, and says what stopped it", async () => {
    answer("assigned");
    const order: string[] = [];
    world.books.sync = {
      online: async (step) => {
        order.push("sent and read");
        const result = await step();
        order.push("read again");
        return result;
      },
    };
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "assigned" });
    expect(order).toEqual(["sent and read", "read again"]);

    world.calls = [];
    world.books.sync = {
      online: async () => {
        throw new OnlineOnlyError("unsent", 3);
      },
    };
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "unsent", unsent: 3 });
    world.books.sync = {
      online: async () => {
        throw new OnlineOnlyError("offline");
      },
    };
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "offline" });
    expect(world.calls).toEqual([]);
  });

  it("is not for a guest's books", async () => {
    world.books = { mode: "guest", organizerId: "guest", sync: undefined };
    expect(await assignRecord("p1", "7F3A9C21")).toEqual({ status: "unavailable" });
    expect(await lookupAccount("7F3A9C21")).toEqual({ status: "unavailable" });
    expect(await withdrawAssignment("a1")).toBe("unavailable");
    expect(await cancelAssignment("a1")).toBe("unavailable");
    expect(world.calls).toEqual([]);
  });
});

describe("looking up an account", () => {
  it("gives the account found, or none", async () => {
    answer([{ display_name: "阿杰", state: "available", player_id: null }]);
    expect(await lookupAccount("7F3A9C21")).toEqual({
      status: "found",
      account: { displayName: "阿杰", state: "available" },
    });
    expect(world.calls[0]).toEqual({
      fn: "account_by_code",
      args: { space: "space-1", code: "7F3A9C21" },
    });
    answer([{ display_name: "阿杰", state: "pending", player_id: "p3" }]);
    expect(await lookupAccount("7F3A9C21")).toEqual({
      status: "found",
      account: { displayName: "阿杰", state: "pending", playerId: "p3" },
    });
    answer([]);
    expect(await lookupAccount("00000000")).toEqual({ status: "none" });
  });
});

describe("the outcomes of ending or confirming", () => {
  it("are given as the functions give them", async () => {
    answer("withdrawn");
    expect(await withdrawAssignment("a1")).toBe("withdrawn");
    answer("changed");
    expect(await withdrawAssignment("a1")).toBe("changed");
    expect(await cancelAssignment("a1")).toBe("changed");
    answer("cancelled");
    expect(await cancelAssignment("a1")).toBe("cancelled");
    // Named by the assignment the page read, never by the record: a page left open over a
    // reassignment ends nothing else
    expect(world.calls.at(-1)).toEqual({
      fn: "cancel_assignment",
      args: { space: "space-1", assignment: "a1" },
    });
    expect(world.calls.find(({ fn }) => fn === "withdraw_assignment")).toEqual({
      fn: "withdraw_assignment",
      args: { space: "space-1", assignment: "a1" },
    });
    answer("confirmed");
    expect(await confirmAssignment("a1")).toBe("confirmed");
    answer("gone");
    expect(await confirmAssignment("a1")).toBe("gone");
    expect(await declineAssignment("a1")).toBe("gone");
    expect(await leaveRecord("a1")).toBe("gone");
    answer("declined");
    expect(await declineAssignment("a1")).toBe("declined");
    answer("left");
    expect(await leaveRecord("a1")).toBe("left");
    expect(world.calls.at(-1)).toEqual({ fn: "leave_record", args: { assignment: "a1" } });
  });
});

describe("reading assignments", () => {
  const read = <T>(options: { queryKey: readonly unknown[]; queryFn?: unknown }) =>
    new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
      options as Parameters<QueryClient["fetchQuery"]>[0],
    ) as Promise<T>;

  it("gives the space's, with the account's name and code", async () => {
    answer([
      {
        id: "a1",
        player_id: "p1",
        status: "pending",
        display_name: "阿杰",
        code: "7F3A9C21",
        assigned_at: "2026-11-29T01:00:00Z",
        confirmed_at: null,
      },
    ]);
    expect(await read(spaceAssignmentsQuery("space-1"))).toEqual([
      {
        id: "a1",
        playerId: "p1",
        status: "pending",
        displayName: "阿杰",
        code: "7F3A9C21",
        assignedAt: "2026-11-29T01:00:00Z",
      },
    ]);
  });

  it("gives the account's, with what it may know of each record", async () => {
    answer([
      {
        id: "a1",
        organizer_id: "space-1",
        status: "confirmed",
        host_name: "老王",
        record_name: "阿杰",
        record_number: 1,
        games: 16,
        first_day: "2026-08-24",
        last_day: "2026-11-18",
        assigned_at: "2026-11-29T01:00:00Z",
        confirmed_at: "2026-11-29T02:00:00Z",
      },
      {
        id: "a2",
        organizer_id: "space-2",
        status: "pending",
        host_name: "大刘",
        record_name: "小新",
        record_number: null,
        games: 0,
        first_day: null,
        last_day: null,
        assigned_at: "2026-11-29T03:00:00Z",
        confirmed_at: null,
      },
    ]);
    expect(await read(myAssignmentsQuery("u1"))).toEqual([
      {
        id: "a1",
        spaceId: "space-1",
        status: "confirmed",
        hostName: "老王",
        recordName: "阿杰",
        recordNumber: 1,
        games: 16,
        firstDay: "2026-08-24",
        lastDay: "2026-11-18",
        assignedAt: "2026-11-29T01:00:00Z",
        confirmedAt: "2026-11-29T02:00:00Z",
      },
      {
        id: "a2",
        spaceId: "space-2",
        status: "pending",
        hostName: "大刘",
        recordName: "小新",
        games: 0,
        assignedAt: "2026-11-29T03:00:00Z",
      },
    ]);
  });

  it("never fail: with no answer they are not known (null), and nothing shows", async () => {
    failing({ code: "PGRST202" }, 404);
    expect(await read(myAssignmentsQuery("u1"))).toBeNull();
    expect(await read(spaceAssignmentsQuery("space-1"))).toBeNull();
  });

  it("keep what they had where a read again gets no answer", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    answer([
      {
        id: "a1",
        player_id: "p1",
        status: "pending",
        display_name: "阿杰",
        code: "7F3A9C21",
        assigned_at: "2026-11-29T01:00:00Z",
        confirmed_at: null,
      },
    ]);
    const first = await client.fetchQuery(spaceAssignmentsQuery("space-1"));

    failing({}, 0);
    const again = await client.fetchQuery({ ...spaceAssignmentsQuery("space-1"), staleTime: 0 });

    expect(again).toEqual(first);
    expect(client.getQueryState(spaceAssignmentsKey("space-1"))?.status).toBe("success");
  });

  it("are read again where nothing was known, and kept where something was", async () => {
    // As the app keeps its reads: 30s
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    failing({}, 0);
    expect(await client.fetchQuery(myAssignmentsQuery("u1"))).toBeNull();

    answer([]);
    expect(await client.fetchQuery(myAssignmentsQuery("u1"))).toEqual([]);
    expect(world.calls.filter(({ fn }) => fn === "my_assignments")).toHaveLength(2);

    // Known now: taken as current, not read a third time
    await client.fetchQuery(myAssignmentsQuery("u1"));
    expect(world.calls.filter(({ fn }) => fn === "my_assignments")).toHaveLength(2);
  });
});

describe("the space's assignments on a page", () => {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
      children,
    );

  it("are read for an account's books", async () => {
    answer([]);
    const { result } = renderHook(() => useSpaceAssignments(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(world.calls).toEqual([{ fn: "space_assignments", args: { space: "space-1" } }]);
  });

  it("are never read for a guest's", async () => {
    world.books = { mode: "guest", organizerId: "guest", sync: undefined };
    const { result } = renderHook(() => useSpaceAssignments(), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(world.calls).toEqual([]);
  });
});
