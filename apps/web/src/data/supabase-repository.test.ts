import { cents, type Game } from "@holdem-knight/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { createSupabaseRepository } from "./supabase-repository";

const SPACE = "space";

const game = (id: string, more: Record<string, unknown> = {}): Game =>
  ({
    id,
    organizerId: SPACE,
    currency: "CNY",
    smallBlindChips: 5,
    bigBlindChips: 10,
    chipRatio: { chips: 1, amount: cents(100) },
    status: "open",
    createdAt: 1,
    ...more,
  }) as Game;

type Row = Record<string, unknown>;

/**
 * A client that answers every read of a table with its rows, as the API would: enough of the
 * query builder for the reads, filtering by `eq` on the columns the rows carry.
 */
function stubClient(tables: Record<string, Row[]>): SupabaseClient {
  const query = (rows: Row[]) => {
    let kept = rows;
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        if (column !== "organizer_id" && column !== "collection") {
          kept = kept.filter((row) => row[column] === value);
        }
        return builder;
      },
      order: () => builder,
      range: async (from: number, to: number) => ({
        data: kept.slice(from, to + 1),
        error: null,
        status: 200,
      }),
      maybeSingle: async () => ({ data: kept[0] ?? null, error: null, status: 200 }),
      // Kept or not, the row there stays as it is: a newer version's, in these tests
      upsert: async () => ({ error: null, status: 201 }),
    };
    return builder;
  };
  return { from: (table: string) => query(tables[table] ?? []) } as unknown as SupabaseClient;
}

const row = (data: { id: string }, more: Row = {}): Row => ({ id: data.id, data, ...more });

describe("reading an account's space", () => {
  it("sets aside a row that does not fit, and returns the rest", async () => {
    const onSetAside = vi.fn();
    const repository = createSupabaseRepository(
      stubClient({
        games: [row(game("a")), row(game("f2", { status: "future" })), row(game("b"))],
      }),
      SPACE,
      { onSetAside },
    );
    expect((await repository.games.list()).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(onSetAside).toHaveBeenCalledWith([{ collection: "games", id: "f2" }]);
  });

  it("returns nothing for one record set aside, and tells of it", async () => {
    const onSetAside = vi.fn();
    const repository = createSupabaseRepository(
      stubClient({ games: [row(game("f2", { status: "future" }))] }),
      SPACE,
      { onSetAside },
    );
    expect(await repository.games.get("f2")).toBeUndefined();
    expect(onSetAside).toHaveBeenCalledWith([{ collection: "games", id: "f2" }]);
  });

  it("names the game of a ledger event or hand set aside from its row, trusting only strings", async () => {
    const event = {
      id: "e9",
      organizerId: SPACE,
      gameId: "f1",
      occurredAt: 1,
      type: "future_event",
    };
    const repository = createSupabaseRepository(
      stubClient({
        ledger_events: [
          row(event, { game_id: "f1" }),
          // A row with nothing to go by but its ID
          { id: "e8", game_id: 7, data: { gameId: 3 } },
        ],
        insurance_hands: [{ id: "h9", game_id: "f1", data: { id: "h9", step: "future_step" } }],
      }),
      SPACE,
    );
    const { books, setAside } = await repository.readable.books();
    expect(books.ledgerEvents).toEqual([]);
    expect(books.insuranceHands).toEqual([]);
    expect(setAside).toEqual([
      { collection: "ledgerEvents", id: "e9", gameId: "f1" },
      { collection: "ledgerEvents", id: "e8" },
      { collection: "insuranceHands", id: "h9", gameId: "f1" },
    ]);
  });

  it("sets aside a summary and a players' copy under their game's ID", async () => {
    const repository = createSupabaseRepository(
      stubClient({
        game_summaries: [{ id: "g1", data: { id: "g1", basis: 3 } }],
        player_game_views: [{ game_id: "g2", player_id: "p", data: { gameId: "g2" } }],
      }),
      SPACE,
    );
    expect(await repository.readable.summaries()).toEqual({
      records: [],
      setAside: [{ collection: "gameSummaries", id: "g1" }],
    });
    expect(await repository.readable.views()).toEqual({
      records: [],
      setAside: [{ collection: "playerViews", id: "g2", gameId: "g2" }],
    });
    // A plain list leaves them out rather than failing
    await expect(repository.gameSummaries.list()).resolves.toEqual([]);
    await expect(repository.playerViews.list()).resolves.toEqual([]);
  });

  it("sets aside a game's copies once, taking its ID from the column or else the document", async () => {
    const repository = createSupabaseRepository(
      stubClient({
        player_game_views: [
          { game_id: "g3", player_id: "p", data: { gameId: "g3" } },
          { game_id: "g3", player_id: "q", data: { gameId: "g3" } },
          { game_id: null, player_id: "r", data: { gameId: "g4" } },
        ],
      }),
      SPACE,
    );
    expect((await repository.readable.views()).setAside).toEqual([
      { collection: "playerViews", id: "g3", gameId: "g3" },
      { collection: "playerViews", id: "g4", gameId: "g4" },
    ]);
  });

  it("takes an own record kept in a form it cannot read as kept, not as a failure to send again", async () => {
    const onSetAside = vi.fn();
    const own = {
      id: "__organizer__",
      organizerId: SPACE,
      name: "老王",
      initials: "lw",
      createdAt: 1,
    };
    const repository = createSupabaseRepository(
      // Its name is empty, which this version refuses
      stubClient({ players: [{ id: own.id, data: { ...own, name: "" } }] }),
      SPACE,
      { onSetAside },
    );
    await expect(repository.players.ensure(own)).resolves.toEqual(own);
    expect(onSetAside).toHaveBeenCalledWith([{ collection: "players", id: "__organizer__" }]);
  });

  it("still refuses to write a record that does not fit", async () => {
    const repository = createSupabaseRepository(stubClient({}), SPACE);
    await expect(
      repository.games.save(game("f2", { status: "future" }) as unknown as Game),
    ).rejects.toThrow(/not valid/);
  });
});
