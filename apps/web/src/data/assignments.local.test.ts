/**
 * Assigning a record through the app's own client, against the local Supabase (`pnpm test:local`):
 * the host assigns a record that is still only on the device, which is sent first; the account
 * reads the request, confirms and leaves (ADR 0056).
 */
import "fake-indexeddb/auto";

import type { Player } from "@holdem-knight/core";
import { createClient } from "@supabase/supabase-js";
import Dexie from "dexie";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { TERMS_VERSION } from "@/lib/terms";
import { createAccountDatabase } from "./account-database";
import { createAccountRepository } from "./account-repository";
import { createSupabaseRemote } from "./supabase-remote";
import { createSync, memoryLock, type Sync } from "./sync";

/** The books in use, which the test opens for the host */
const inUse = vi.hoisted(() => ({
  books: undefined as
    | { mode: "account"; organizerId: string; sync: Sync; organizerName: string }
    | undefined,
}));

vi.mock(".", () => ({
  booksInUse: () => inUse.books,
  useBooks: () => ({ status: "open", key: "account", mode: "account" }),
}));

// Node has a navigator with no word on the connection; the app reads none as offline
Object.defineProperty(navigator, "onLine", { value: true, configurable: true });

const { supabase } = await import("./supabase");
const {
  assignRecord,
  confirmAssignment,
  leaveRecord,
  lookupAccount,
  myAssignmentsQuery,
  spaceAssignmentsQuery,
  withdrawAssignment,
} = await import("./assignments");

const { SUPABASE_URL: url } = import.meta.env;
const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
/** For making accounts, reading past the app and clearing them away. Never for what is under test. */
const admin = createClient(url, import.meta.env.SUPABASE_SECRET_KEY, quiet);
const password = `pw-${crypto.randomUUID()}`;
const made: string[] = [];
let opened: Dexie | undefined;

interface Made {
  readonly id: string;
  readonly email: string;
  readonly code: string;
}

async function account(name: string): Promise<Made> {
  const email = `assign-${crypto.randomUUID()}@example.com`;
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

const read = <T>(options: { queryKey: readonly unknown[] }) =>
  // Each read is fresh: nothing is kept between the two accounts
  import("@tanstack/react-query").then(
    ({ QueryClient }) =>
      new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
        options as never,
      ) as Promise<T>,
  );

const linkOf = async (space: string, id: string) =>
  (
    await admin
      .from("players")
      .select("linked_user_id")
      .eq("organizer_id", space)
      .eq("id", id)
      .single()
  ).data?.linked_user_id as string | null | undefined;

let host: Made;
let target: Made;
let space: string;

beforeAll(async () => {
  if (!supabase) throw new Error("The app is built without a project");
  host = await account("老王");
  target = await account("阿杰");
  await signInAs(host);
  space = (await supabase.from("organizers").select("id").single()).data?.id as string;

  const db = createAccountDatabase(space, `test-assign-${crypto.randomUUID()}`);
  opened = db;
  const remote = createSupabaseRemote(supabase, space);
  const sync = createSync({
    db,
    remote,
    lock: memoryLock(),
    lockName: db.name,
    online: () => true,
    reauth: async () => !(await supabase.auth.refreshSession()).error,
    later: () => () => {},
  });
  // Nothing is sent as it is written, so the record is only on the device until a step sends it
  const repository = createAccountRepository(db, space, {
    changed: () => {},
    restore: (data) => sync.online(() => remote.restore(data)),
  });
  sync.start();
  await sync.pull();
  const record: Player = {
    id: "p1",
    organizerId: space,
    name: "阿杰",
    initials: "aj",
    createdAt: 1,
    number: 1,
  };
  await repository.players.save(record);
  inUse.books = { mode: "account", organizerId: space, organizerName: "老王", sync };
});

afterAll(async () => {
  await supabase?.auth.signOut({ scope: "local" });
  if (opened) {
    opened.close();
    await Dexie.delete(opened.name);
  }
  await Promise.all(made.map((id) => admin.auth.admin.deleteUser(id)));
});

describe("assigning a record through the app", () => {
  it("finds the account by its code, and assigns a record still only on the device", async () => {
    expect(await linkOf(space, "p1")).toBeUndefined();
    expect(await lookupAccount(target.code)).toEqual({
      status: "found",
      account: { displayName: "阿杰", state: "available" },
    });
    expect(await lookupAccount(host.code)).toEqual({
      status: "found",
      account: { displayName: "老王", state: "own" },
    });
    expect(await assignRecord("p1", target.code)).toEqual({ status: "assigned" });
    // Sent first, and not linked until the account confirms
    expect(await linkOf(space, "p1")).toBeNull();
    expect(await read(spaceAssignmentsQuery(space))).toEqual([
      expect.objectContaining({
        playerId: "p1",
        status: "pending",
        displayName: "阿杰",
        code: target.code,
      }),
    ]);
    expect(await assignRecord("p1", target.code)).toEqual({ status: "record-taken" });
  });

  it("is read and confirmed by the account, which links the record", async () => {
    await signInAs(target);
    const [request, ...more] = await read<{ id: string; status: string }[]>(
      myAssignmentsQuery(target.id),
    );
    expect(more).toEqual([]);
    expect(request).toEqual(
      expect.objectContaining({
        status: "pending",
        hostName: "老王",
        recordName: "阿杰",
        recordNumber: 1,
        games: 0,
      }),
    );
    expect(await confirmAssignment(request?.id ?? "")).toBe("confirmed");
    expect(await linkOf(space, "p1")).toBe(target.id);
    expect(await confirmAssignment(request?.id ?? "")).toBe("gone");
  });

  it("ends when the account leaves, after which the host may assign again", async () => {
    const [record] = await read<{ id: string }[]>(myAssignmentsQuery(target.id));
    expect(await leaveRecord(record?.id ?? "")).toBe("left");
    expect(await linkOf(space, "p1")).toBeNull();
    expect(await read(myAssignmentsQuery(target.id))).toEqual([]);
    await signInAs(host);
    expect(await assignRecord("p1", target.code)).toEqual({ status: "assigned" });
    const [seen] = await read<{ id: string }[]>(spaceAssignmentsQuery(space));
    expect(await withdrawAssignment(seen?.id ?? "")).toBe("withdrawn");
    expect(await read(spaceAssignmentsQuery(space))).toEqual([]);
    // A page left open over a reassignment withdraws nothing of the new request
    expect(await assignRecord("p1", target.code)).toEqual({ status: "assigned" });
    expect(await withdrawAssignment(seen?.id ?? "")).toBe("changed");
    const [now] = await read<{ id: string }[]>(spaceAssignmentsQuery(space));
    expect(now?.id).not.toBe(seen?.id);
    expect(await withdrawAssignment(now?.id ?? "")).toBe("withdrawn");
  });
});
