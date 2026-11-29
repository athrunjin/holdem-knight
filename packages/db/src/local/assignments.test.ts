/**
 * The main rules of `assignments.test.ts`, through the real sign-in and the API of a local
 * Supabase: a host assigns a record by an account's code, the account confirms and reads the
 * record's copies, and either side ends it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { adminClient, appClient, localStack } from "./stack";

const stack = localStack();
const admin = adminClient(stack);
const run = crypto.randomUUID().slice(0, 8);
const password = `pw-${crypto.randomUUID()}`;

interface Account {
  readonly id: string;
  readonly client: SupabaseClient;
  readonly space: string;
  readonly code: string;
}

const made: string[] = [];

async function account(name: string): Promise<Account> {
  const email = `assign-${name}-${run}@example.com`;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  made.push(id);
  const client = appClient(stack);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const space = (await client.from("organizers").select("id").single()).data?.id as string;
  const code = (await client.from("profiles").select("code").single()).data?.code as string;
  if (!space || !code) throw new Error("No space or code for the account");
  return { id, client, space, code };
}

let host: Account;
let target: Account;
let third: Account;

const rpc = async (account: Account, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await account.client.rpc(fn, args);
  expect(error, fn).toBeNull();
  return data as unknown;
};
const assign = (to: string) =>
  rpc(host, "assign_record", { space: host.space, record: "p1", code: to });
const pending = async () => {
  const rows = (await rpc(target, "my_assignments", {})) as { id: string; status: string }[];
  return rows;
};
const copies = async (account: Account) =>
  (await account.client.from("player_game_views").select("player_id")).data;

beforeAll(async () => {
  host = await account("host");
  target = await account("target");
  third = await account("third");
  const game = { organizer_id: host.space, id: "g1" };
  expect(
    (
      await host.client.from("games").insert({
        ...game,
        data: { id: "g1", organizerId: host.space, status: "settled", createdAt: 1 },
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await host.client.from("players").insert({
        organizer_id: host.space,
        id: "p1",
        data: {
          id: "p1",
          organizerId: host.space,
          name: "阿杰",
          initials: "aj",
          createdAt: 1,
          number: 1,
        },
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await host.client.from("game_summaries").insert({
        ...game,
        data: {
          id: "g1",
          organizerId: host.space,
          day: "2026-11-21",
          currency: "CNY",
          players: [{ playerId: "p1" }],
        },
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await host.client.from("player_game_views").insert({
        organizer_id: host.space,
        game_id: "g1",
        player_id: "p1",
        data: { gameId: "g1", organizerId: host.space, playerId: "p1" },
      })
    ).error,
  ).toBeNull();
});

afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
});

describe("assigning a record through the API", () => {
  it("finds the account by a code typed loosely, and refuses the host's own", async () => {
    const loose = ` ${target.code.slice(0, 4).toLowerCase()}-${target.code.slice(4)} `;
    expect(await rpc(host, "account_by_code", { space: host.space, code: loose })).toEqual([
      { display_name: "target", state: "available", player_id: null },
    ]);
    expect(await assign(host.code)).toBe("own");
    expect(await assign("00000000")).toBe("no-account");
    const refused = await third.client.rpc("account_by_code", {
      space: host.space,
      code: target.code,
    });
    expect(refused.error?.code).toBe("42501");
  });

  it("waits for the account, which reads the request and nothing of the space", async () => {
    expect(await assign(target.code)).toBe("assigned");
    expect(await pending()).toEqual([
      expect.objectContaining({
        status: "pending",
        host_name: "host",
        record_name: "阿杰",
        record_number: 1,
        games: 1,
        first_day: "2026-11-21",
        last_day: "2026-11-21",
      }),
    ]);
    expect(await copies(target)).toEqual([]);
    expect((await target.client.from("players").select("id")).data).toEqual([]);
    expect(await rpc(third, "my_assignments", {})).toEqual([]);
    expect(await assign(third.code)).toBe("record-taken");
  });

  it("links the record when confirmed, which opens its copies to the account", async () => {
    const [request] = await pending();
    expect(await rpc(third, "confirm_assignment", { assignment: request?.id })).toBe("gone");
    expect(await rpc(target, "confirm_assignment", { assignment: request?.id })).toBe("confirmed");
    expect(await copies(target)).toEqual([{ player_id: "p1" }]);
    expect(await copies(third)).toEqual([]);
    const listed = await rpc(host, "space_assignments", { space: host.space });
    expect(listed).toEqual([
      expect.objectContaining({ player_id: "p1", status: "confirmed", code: target.code }),
    ]);
  });

  it("keeps the link when the host saves the record again", async () => {
    const saved = await host.client.from("players").upsert({
      organizer_id: host.space,
      id: "p1",
      data: { id: "p1", organizerId: host.space, name: "阿杰哥", initials: "ajg", createdAt: 1 },
    });
    expect(saved.error).toBeNull();
    expect(await copies(target)).toEqual([{ player_id: "p1" }]);
  });

  it("ends when the account leaves, and the host may assign again", async () => {
    const [record] = await pending();
    expect(await rpc(target, "leave_record", { assignment: record?.id })).toBe("left");
    expect(await copies(target)).toEqual([]);
    expect(await pending()).toEqual([]);
    expect(await assign(target.code)).toBe("assigned");
    const [listed] = (await rpc(host, "space_assignments", { space: host.space })) as {
      id: string;
    }[];
    expect(
      await rpc(host, "withdraw_assignment", { space: host.space, assignment: listed?.id }),
    ).toBe("withdrawn");
    // A page left open over that withdraw finds nothing to withdraw
    expect(
      await rpc(host, "withdraw_assignment", { space: host.space, assignment: listed?.id }),
    ).toBe("changed");
  });

  it("is closed to a visitor, and no account writes the table or reads the log", async () => {
    const visitor = appClient(stack);
    const call = await visitor.rpc("my_assignments");
    expect(call.error?.code).toBe("42501");
    const read = await visitor.from("record_assignments").select("*");
    expect(read.error?.code).toBe("42501");
    const log = await host.client.from("record_assignment_log").select("*");
    expect(log.error?.code).toBe("42501");
    const written = await host.client
      .from("record_assignments")
      .insert({ organizer_id: host.space, player_id: "p1", user_id: target.id, status: "pending" });
    expect(written.error?.code).toBe("42501");
  });
});
