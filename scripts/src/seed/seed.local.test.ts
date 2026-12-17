/**
 * The seed against the local Supabase (`pnpm test:local`): it makes the scenario, makes it again
 * with the same result, and clears it away to nothing. It deletes the seed's accounts, so a
 * session's own seed is gone afterwards: run `pnpm seed:local` again.
 */
import { afterAll, describe, expect, it } from "vitest";

import { localClients } from "../local/guard";
import { clean, countSeed, seed, seedFuture } from "./seed";

const clients = localClients();

afterAll(async () => {
  await clean(clients);
});

describe("pnpm seed:local", () => {
  it("makes the scenario, the same each time, and clears it away", async () => {
    const first = await seed(clients);
    // A and C, and C's eight other hosts, each with a record of C's
    const expected = {
      accounts: 10,
      spaces: 10,
      games: 25,
      players: 33,
      game_summaries: 22,
      record_assignments: 9,
    };
    expect(first.counts).toMatchObject(expected);
    expect(first.counts.ledger_events).toBeGreaterThan(0);
    expect(first.counts.player_game_views).toBeGreaterThan(0);

    const g1 = first.games.find(({ id }) => id === "g1");
    expect(g1).toMatchObject({
      owner: "a",
      state: "settled",
      hostFigure: "+¥5,002.10",
      options: ["insurance", "wage", "tableFee", "rake"],
    });
    // As the app reads it: the summary A's account keeps for g1
    const kept = await clients.admin
      .from("game_summaries")
      .select("data")
      .eq("organizer_id", first.accounts.a.space)
      .eq("id", "g1")
      .single();
    expect(kept.error).toBeNull();
    expect(kept.data?.data.income.rake).toBeGreaterThan(0);

    const assignment = await clients.admin
      .from("record_assignments")
      .select("status, player_id")
      .eq("organizer_id", first.accounts.a.space)
      .single();
    expect(assignment.data).toEqual({ status: "confirmed", player_id: "p-ajie" });
    const confirmed = await clients.admin
      .from("record_assignments")
      .select("status")
      .in("organizer_id", [first.accounts.a.space, ...first.hosts.map(({ space }) => space)]);
    expect(confirmed.data).toHaveLength(9);
    expect(confirmed.data?.every(({ status }) => status === "confirmed")).toBe(true);

    const again = await seed(clients);
    expect(again.counts).toEqual(first.counts);

    const { removed, left } = await clean(clients);
    expect(removed).toEqual(first.counts);
    expect(Object.values(left).every((count) => count === 0)).toBe(true);
    expect(Object.values(await countSeed(clients.admin)).every((count) => count === 0)).toBe(true);
  });

  it("adds the newer version's records once, at the times they were first given", async () => {
    const { accounts } = await seed(clients);
    const rowsOf = async (table: string, column: string) => {
      const { data, error } = await clients.admin
        .from(table)
        .select("id, data")
        .eq("organizer_id", accounts.a.space)
        .in(column, ["f1", "f2"])
        .order("id");
      expect(error).toBeNull();
      return data ?? [];
    };
    const all = async () => ({
      games: await rowsOf("games", "id"),
      events: await rowsOf("ledger_events", "game_id"),
      hands: await rowsOf("insurance_hands", "game_id"),
    });

    const now = Date.now();
    const added = await seedFuture(clients, now);
    const first = await all();
    expect(first.games.map(({ id }) => id)).toEqual(["f1", "f2"]);
    expect(first.events).toHaveLength(5);
    expect(first.hands).toHaveLength(1);

    const again = await seedFuture(clients, now + 2 * 60 * 60_000);
    expect(await all()).toEqual(first);
    expect(again).toEqual(added);
  });
});
