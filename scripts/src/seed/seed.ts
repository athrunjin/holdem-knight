/**
 * Writes the standard scenario to the local Supabase, and clears it away. Each account signs in
 * with the public key and its books are written through the app's own repository, the one its
 * sync sends every change through (`createSupabaseRemote`), so row-level security and the
 * records' schemas apply as they do in the app. The secret key only makes and deletes the
 * accounts, and counts what is left.
 */
import {
  type Currency,
  formatMoney,
  type Game,
  ORGANIZER_PLAYER_ID,
  organizerResult,
  type PlayerChargeStatus,
} from "@holdem-knight/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseRepository } from "@/data/supabase-repository";
import { TERMS_VERSION } from "@/lib/terms";

import type { LocalClients } from "../local/guard";
import {
  HOST_A,
  OTHER_HOSTS,
  type OtherHost,
  PLAYER_C,
  SEED_EMAILS,
  SEED_PASSWORD,
  type SeedAccount,
} from "./accounts";
import {
  C_RECORD_ID,
  FUTURE_GAME_AGE,
  futureBooks,
  hostBooks,
  type LiveFigures,
  OTHER_HOST_GAMES,
  otherHostBooks,
  playerBooks,
  type SeededBooks,
  type SeededGame,
} from "./scenario";

/** The tables an account's books are kept in, counted for the seed's spaces and accounts. */
const SPACE_TABLES = [
  "games",
  "players",
  "ledger_events",
  "game_summaries",
  "player_game_views",
  "record_assignments",
] as const;

export type Counts = Record<(typeof SPACE_TABLES)[number] | "accounts" | "spaces", number>;

async function seedUsers(admin: SupabaseClient) {
  const wanted = new Set(SEED_EMAILS);
  const found: { id: string; email: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email && wanted.has(user.email)) found.push({ id: user.id, email: user.email });
    }
    if (data.users.length < 1000) return found;
  }
}

/** What the seed's accounts have in the database now: 0 everywhere once they are cleared. */
export async function countSeed(admin: SupabaseClient): Promise<Counts> {
  const users = (await seedUsers(admin)).map(({ id }) => id);
  const counts = { accounts: users.length } as Counts;
  const spaces =
    users.length === 0
      ? []
      : ((await admin.from("organizers").select("id").in("owner_id", users)).data ?? []).map(
          ({ id }) => id as string,
        );
  counts.spaces = spaces.length;
  for (const table of SPACE_TABLES) {
    if (spaces.length === 0) {
      counts[table] = 0;
      continue;
    }
    const { count, error } = await admin
      .from(table)
      .select("*", { count: "exact", head: true })
      .in("organizer_id", spaces);
    if (error) throw new Error(`${table}: ${error.message}`);
    counts[table] = count ?? 0;
  }
  return counts;
}

/** Deletes the seed's accounts; their spaces and everything in them go with them. */
export async function clean(clients: LocalClients): Promise<{ removed: Counts; left: Counts }> {
  const removed = await countSeed(clients.admin);
  for (const { id } of await seedUsers(clients.admin)) {
    const { error } = await clients.admin.auth.admin.deleteUser(id);
    if (error) throw error;
  }
  return { removed, left: await countSeed(clients.admin) };
}

type Account = SeedAccount | OtherHost;

interface Signed<A extends Account = Account> {
  readonly account: A;
  readonly client: SupabaseClient;
  readonly userId: string;
  readonly space: string;
  readonly code: string;
}

async function createAndSignIn<A extends Account>(
  clients: LocalClients,
  account: A,
): Promise<Signed<A>> {
  const created = await clients.admin.auth.admin.createUser({
    email: account.email,
    password: SEED_PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: account.displayName, terms_version: TERMS_VERSION },
  });
  if (created.error) throw created.error;
  const client = clients.app();
  const signedIn = await client.auth.signInWithPassword({
    email: account.email,
    password: SEED_PASSWORD,
  });
  if (signedIn.error) throw signedIn.error;
  const userId = signedIn.data.user.id;
  const space = await client.from("organizers").select("id").eq("owner_id", userId).single();
  if (space.error) throw new Error(`${account.email}'s space: ${space.error.message}`);
  const profile = await client.from("profiles").select("code").eq("id", userId).single();
  if (profile.error) throw new Error(`${account.email}'s profile: ${profile.error.message}`);
  return {
    account,
    client,
    userId,
    space: space.data.id as string,
    code: profile.data.code as string,
  };
}

/** Writes the books as the device sends them: records first, then each game and what follows it. */
async function writeBooks({ client, space }: Signed, books: SeededBooks) {
  const repository = createSupabaseRepository(client, space);
  for (const player of books.players) {
    if (player.id === ORGANIZER_PLAYER_ID) await repository.players.ensure(player);
    else await repository.players.save(player);
  }
  for (const { game, events, summary, views } of books.games) {
    await repository.games.save(game);
    await repository.ledger.appendMissing(events);
    if (summary) {
      await repository.gameSummaries.save(summary);
      await repository.playerViews.replace(game.id, views);
    }
  }
}

async function rpc(client: SupabaseClient, fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as unknown;
}

/** A host's record 阿杰 (`C_RECORD_ID` in every host's books) assigned to C by C's code, and confirmed by C. */
async function assign(host: Signed, player: Signed) {
  const assigned = await rpc(host.client, "assign_record", {
    space: host.space,
    record: C_RECORD_ID,
    code: player.code,
  });
  if (assigned !== "assigned") throw new Error(`assign_record answered ${String(assigned)}`);
  const mine = (await rpc(player.client, "my_assignments")) as { id: string; status: string }[];
  const pending = mine.find(({ status }) => status === "pending");
  if (!pending) throw new Error("C has no assignment to confirm");
  const confirmed = await rpc(player.client, "confirm_assignment", { assignment: pending.id });
  if (confirmed !== "confirmed")
    throw new Error(`confirm_assignment answered ${String(confirmed)}`);
}

const moneyIn = (currency: Currency) => (amount: number) =>
  formatMoney(amount as never, { currency, locale: "zh-CN", signDisplay: "exceptZero" });

/** A game in progress with pauses: when each began and ended, and each player's charges then. */
function liveEntry(game: Game, live: LiveFigures) {
  const money = moneyIn(game.currency);
  const minuteOf = (at: number) => Math.round((at - game.createdAt) / 60_000);
  const status = ({ seatedMs, tableFee, wageParts }: PlayerChargeStatus) => ({
    seatedMinutes: Math.floor(seatedMs / 60_000),
    wage: money(wageParts.reduce((all, part) => all + part.amount, 0)),
    tableFee: money(tableFee),
  });
  return {
    note: "As `core` gave them at seededAt; minutes count from the game's start",
    at: new Date(live.at).toISOString(),
    pauses: Object.fromEntries(
      Object.entries(live.pauses).map(([playerId, spans]) => [
        playerId,
        spans.map(({ from, to }) => ({
          fromMinute: minuteOf(from),
          from: new Date(from).toISOString(),
          ...(to === undefined
            ? { to: "still paused" }
            : { toMinute: minuteOf(to), to: new Date(to).toISOString() }),
        })),
      ]),
    ),
    charges: Object.fromEntries(
      live.statuses.map((s) => {
        const without = live.withoutPauses.find(({ playerId }) => playerId === s.playerId);
        return [s.playerId, { ...status(s), ...(without && { withoutPauses: status(without) }) }];
      }),
    ),
  };
}

/** What a spec names a game's row by. */
function gameEntry(owner: Pick<Account, "key">, seeded: SeededGame) {
  const { game, summary } = seeded;
  const money = moneyIn(game.currency);
  const options = (["insurance", "wage", "tableFee", "rake"] as const).filter(
    (option) => game[option] !== undefined,
  );
  const figure = summary && organizerResult(summary);
  const transfers = summary?.transfers ?? [];
  return {
    id: seeded.id,
    owner: owner.key,
    name: seeded.name,
    state: seeded.state,
    link: `/games/${seeded.id}`,
    day: summary?.day,
    currency: game.currency,
    blinds: `${game.smallBlindChips}/${game.bigBlindChips}`,
    ratio: `${game.chipRatio.chips}:1`,
    options,
    ...(figure && {
      hostFigure: money(figure.total),
      hostFigureCents: figure.total,
      parts: Object.fromEntries(
        Object.entries(figure.parts)
          .filter(([, amount]) => amount !== 0)
          .map(([part, amount]) => [part, money(amount)]),
      ),
    }),
    ...(seeded.live && { live: liveEntry(seeded.game, seeded.live) }),
    marks: {
      owed: transfers.some(({ done, bad }) => !done && !bad),
      badDebt: transfers.some(({ done, bad }) => !done && bad === true),
    },
    ...(summary && {
      players: Object.fromEntries(
        summary.players.map((player) => [
          player.playerId,
          {
            total: money(player.total),
            chipNet: money(player.chipNet),
            ...(player.share !== 0 && { share: money(player.share) }),
            ...(player.insurance !== 0 && { insurance: money(player.insurance) }),
            ...(player.wage !== 0 && { wage: money(player.wage) }),
            ...(player.tableFee !== 0 && { tableFee: money(player.tableFee) }),
          },
        ]),
      ),
    }),
  };
}

export interface Scenario {
  readonly note: string;
  readonly seededAt: string;
  readonly password: string;
  readonly accounts: Record<
    "a" | "c",
    {
      readonly displayName: string;
      readonly email: string;
      readonly origin: string;
      readonly role: string;
      readonly userId: string;
      readonly space: string;
      readonly code: string;
    }
  >;
  /** C's other hosts, oldest assignment first, after A */
  readonly hosts: readonly {
    readonly key: string;
    readonly displayName: string;
    readonly email: string;
    readonly userId: string;
    readonly space: string;
  }[];
  readonly assignment: { readonly host: "a"; readonly record: string; readonly account: "c" };
  /** Every host's record of C, assigned and confirmed in this order */
  readonly assignments: readonly { readonly host: string; readonly record: string }[];
  readonly games: ReturnType<typeof gameEntry>[];
  readonly counts: Counts;
}

/** Clears the seed's accounts, then makes the scenario again: the same state however often it runs. */
export async function seed(clients: LocalClients, now = Date.now()): Promise<Scenario> {
  await clean(clients);
  const host = await createAndSignIn(clients, HOST_A);
  const player = await createAndSignIn(clients, PLAYER_C);
  const a = hostBooks(host.space, now);
  const c = playerBooks(player.space, now);
  await writeBooks(host, a);
  await writeBooks(player, c);
  await assign(host, player);
  const others: { signed: Signed<OtherHost>; books: SeededBooks }[] = [];
  for (const account of OTHER_HOSTS) {
    const plan = OTHER_HOST_GAMES[account.key];
    if (!plan) throw new Error(`${account.key} has no games in OTHER_HOST_GAMES`);
    const signed = await createAndSignIn(clients, account);
    const books = otherHostBooks(signed.space, account.displayName, plan, now);
    await writeBooks(signed, books);
    await assign(signed, player);
    others.push({ signed, books });
  }
  await Promise.all(
    [host, player, ...others.map(({ signed }) => signed)].map(({ client }) =>
      client.auth.signOut(),
    ),
  );

  const accountEntry = ({ account, userId, space, code }: Signed<SeedAccount>) => ({
    displayName: account.displayName,
    email: account.email,
    origin: account.origin,
    role: account.role,
    userId,
    space,
    code,
  });
  return {
    note: "Local Supabase only. Made by `pnpm seed:local`; `pnpm seed:local --clean` deletes it.",
    seededAt: new Date(now).toISOString(),
    password: SEED_PASSWORD,
    accounts: { a: accountEntry(host), c: accountEntry(player) },
    hosts: others.map(({ signed: { account, userId, space } }) => ({
      key: account.key,
      displayName: account.displayName,
      email: account.email,
      userId,
      space,
    })),
    assignment: { host: "a", record: C_RECORD_ID, account: "c" },
    assignments: [HOST_A, ...OTHER_HOSTS].map(({ key }) => ({ host: key, record: C_RECORD_ID })),
    games: [
      ...a.games.map((game) => gameEntry(HOST_A, game)),
      ...c.games.map((game) => gameEntry(PLAYER_C, game)),
      ...others.flatMap(({ signed, books }) =>
        books.games.map((game) => gameEntry(signed.account, game)),
      ),
    ],
    counts: await countSeed(clients.admin),
  };
}

export interface FutureScenario {
  readonly note: string;
  readonly seededAt: string;
  readonly owner: "a";
  /** Read-only on this version: a ledger event and an insurance hand it cannot read */
  readonly locked: {
    readonly id: string;
    readonly link: string;
    readonly name: string;
    readonly options: readonly string[];
    readonly events: readonly string[];
    readonly futureEvent: string;
    readonly futureHand: string;
  };
  /** Not on any list of this version: its status is one it does not know */
  readonly unreadable: { readonly id: string; readonly link: string; readonly status: string };
}

/**
 * Adds host A's records from a newer version, after the standard scenario (`seed`): `f1` through
 * the app's repository, then its newer event and hand and the game `f2` as rows A's own client
 * puts straight into the tables, past the app's checks, as a newer app would. Row-level security
 * applies as it does in the app. Run again, it adds what is missing and leaves the rest: the ledger
 * keeps the times it was first given, so `f1` keeps its start with it.
 */
export async function seedFuture(clients: LocalClients, now = Date.now()): Promise<FutureScenario> {
  const client = clients.app();
  const signedIn = await client.auth.signInWithPassword({
    email: HOST_A.email,
    password: SEED_PASSWORD,
  });
  if (signedIn.error) {
    throw new Error(`Host A cannot sign in (${signedIn.error.message}): run pnpm seed:local first`);
  }
  const owner = await client
    .from("organizers")
    .select("id")
    .eq("owner_id", signedIn.data.user.id)
    .single();
  if (owner.error) throw new Error(`Host A's space: ${owner.error.message}`);
  const space = owner.data.id as string;

  const repository = createSupabaseRepository(client, space);
  const there = await repository.games.get("f1");
  const addedAt = there ? there.createdAt + FUTURE_GAME_AGE : now;
  const { f1, rows } = futureBooks(space, addedAt);
  if (!there) await repository.games.save(f1.game);
  await repository.ledger.appendMissing(f1.events);
  // f1 is there by now, so its rows can name it
  for (const row of rows) {
    const { error } = await client
      .from(row.table)
      .upsert(
        { organizer_id: space, id: row.id, data: row.data },
        { onConflict: "organizer_id,id", ignoreDuplicates: true },
      );
    if (error) throw new Error(`${row.table} ${row.id}: ${error.message}`);
  }
  await client.auth.signOut();

  const [futureEvent, futureHand] = rows;
  return {
    note: "Local Supabase only. Made by `pnpm seed:local --future` after `pnpm seed:local`.",
    seededAt: new Date(addedAt).toISOString(),
    owner: "a",
    locked: {
      id: f1.id,
      link: `/games/${f1.id}`,
      name: f1.name,
      options: (["insurance", "wage", "tableFee", "rake"] as const).filter(
        (option) => f1.game[option] !== undefined,
      ),
      events: f1.events.map(({ id }) => id),
      futureEvent: futureEvent?.id ?? "",
      futureHand: futureHand?.id ?? "",
    },
    unreadable: { id: "f2", link: "/games/f2", status: "future" },
  };
}
