/**
 * Reading the account's games at other hosts' through the app's own client, against the local
 * Supabase (`pnpm test:local`): a host keeps copies of two records' games, assigns one record to
 * the account, and the account reads that record's copies once it has confirmed, and nothing else
 * of the space (ADR 0058).
 */
import { cents, type PlayerGameView } from "@holdem-knight/core";
import { createClient } from "@supabase/supabase-js";
import { QueryClient } from "@tanstack/react-query";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { TERMS_VERSION } from "@/lib/terms";

// The books are no part of these reads
vi.mock(".", () => ({
  booksInUse: () => ({ mode: "guest" }),
  useBooks: () => ({ status: "open" }),
}));

// Node has a navigator with no word on the connection; the app reads none as offline
Object.defineProperty(navigator, "onLine", { value: true, configurable: true });

const { supabase } = await import("./supabase");
const { myAssignmentsQuery } = await import("./assignments");
const { confirmedSpaces, playerGamesQuery } = await import("./player-games");

const { SUPABASE_URL: url } = import.meta.env;
const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
/** For making accounts and clearing them away. Never for what is under test. */
const admin = createClient(url, import.meta.env.SUPABASE_SECRET_KEY, quiet);
const password = `pw-${crypto.randomUUID()}`;
const made: string[] = [];

interface Made {
  readonly id: string;
  readonly email: string;
  readonly code: string;
}

async function account(name: string): Promise<Made> {
  const email = `games-${crypto.randomUUID()}@example.com`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name, terms_version: TERMS_VERSION },
  });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  made.push(id);
  const profile = await admin.from("profiles").select("code").eq("id", id).single();
  if (profile.error) throw profile.error;
  return { id, email, code: profile.data.code as string };
}

async function signInAs({ email }: Made) {
  if (!supabase) throw new Error("The app is built without a project");
  await supabase.auth.signOut({ scope: "local" });
  const signedIn = await supabase.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
}

/** Each read is fresh: nothing is kept between the accounts */
const read = <T>(options: { queryKey: readonly unknown[] }) =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
    options as never,
  ) as Promise<T>;

const copyOf = (space: string, gameId: string, playerId: string): PlayerGameView => ({
  gameId,
  organizerId: space,
  playerId,
  basis: "b",
  name: playerId === "p1" ? "阿杰" : "小白",
  startedAt: 1,
  day: "2026-11-21",
  settledAt: 2,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  handChips: 1000,
  playerCount: 2,
  terms: {},
  difference: cents(0),
  result: {
    playerId,
    boughtChips: 1000,
    cashedOutChips: playerId === "p1" ? 1200 : 800,
    chipNet: cents(playerId === "p1" ? 20000 : -20000),
    share: cents(0),
    insurance: cents(0),
    wage: cents(0),
    tableFee: cents(0),
    total: cents(playerId === "p1" ? 20000 : -20000),
  },
  plan: "fewest",
  transfers: [],
  record: [],
  charges: [],
});

let host: Made;
let target: Made;
let space: string;
let targetSpace: string;

beforeAll(async () => {
  if (!supabase) throw new Error("The app is built without a project");
  host = await account("老王");
  target = await account("阿杰K");
  await signInAs(target);
  targetSpace = (await supabase.from("organizers").select("id").single()).data?.id as string;
  await signInAs(host);
  space = (await supabase.from("organizers").select("id").single()).data?.id as string;
  const rows = async (table: string, values: Record<string, unknown>[]) => {
    const { error } = (await supabase?.from(table).insert(values)) ?? { error: null };
    if (error) throw new Error(`${table}: ${error.message}`);
  };
  await rows(
    "players",
    ["p1", "p2"].map((id, index) => ({
      organizer_id: space,
      id,
      data: {
        id,
        organizerId: space,
        name: id === "p1" ? "阿杰" : "小白",
        initials: id,
        createdAt: 1,
        number: index + 1,
      },
    })),
  );
  await rows(
    "games",
    ["g1", "g2"].map((id) => ({
      organizer_id: space,
      id,
      data: { id, organizerId: space, status: "settled", createdAt: 1 },
    })),
  );
  await rows("player_game_views", [
    ...["p1", "p2"].map((playerId) => ({
      organizer_id: space,
      game_id: "g1",
      player_id: playerId,
      data: copyOf(space, "g1", playerId),
    })),
    // One the app cannot read: it is left out, and the rest are kept
    {
      organizer_id: space,
      game_id: "g2",
      player_id: "p1",
      data: { gameId: "g2", organizerId: space, playerId: "p1" },
    },
  ]);
  const { data, error } = await supabase.rpc("assign_record", {
    space,
    record: "p1",
    code: target.code,
  });
  if (error || data !== "assigned") throw new Error(`Not assigned: ${error?.message ?? data}`);
});

afterAll(async () => {
  await supabase?.auth.signOut({ scope: "local" });
  await Promise.all(made.map((id) => admin.auth.admin.deleteUser(id)));
});

describe("the account's games at other hosts'", () => {
  it("reads nothing of a record only requested", async () => {
    await signInAs(target);
    const assignments = await read<{ spaceId: string; status: string }[]>(
      myAssignmentsQuery(target.id),
    );
    expect(confirmedSpaces(assignments, new Set([targetSpace]))).toEqual([]);
    // Asked for the space all the same, the request reads nothing of it
    expect(await read(playerGamesQuery(target.id, [space]))).toEqual([]);
  });

  it("reads its own record's copies once confirmed, and none of another record", async () => {
    const [request] = await read<{ id: string }[]>(myAssignmentsQuery(target.id));
    const confirmed = await supabase?.rpc("confirm_assignment", { assignment: request?.id });
    expect(confirmed?.data).toBe("confirmed");
    const assignments = await read<{ spaceId: string; status: string }[]>(
      myAssignmentsQuery(target.id),
    );
    const own = new Set([targetSpace]);
    expect(confirmedSpaces(assignments, own)).toEqual([space]);
    expect(await read(playerGamesQuery(target.id, confirmedSpaces(assignments, own)))).toEqual([
      copyOf(space, "g1", "p1"),
    ]);
  });

  it("reads nothing of the account's own space, or of a space it holds no record in", async () => {
    expect(await read(playerGamesQuery(target.id, [targetSpace]))).toEqual([]);
    expect(await read(playerGamesQuery(target.id, [crypto.randomUUID()]))).toEqual([]);
  });
});
