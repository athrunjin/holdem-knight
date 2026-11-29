/**
 * A record assigned to an account by its code (ADR 0056): the functions that assign, confirm and
 * end an assignment, and who reads what of it, as the owner, the account assigned, a third
 * account and a visitor.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  asAccount,
  createTestDatabase,
  row,
  signUp,
  type TestAccount,
  type TestDatabase,
} from "./testing";

let db: TestDatabase;
/** The owner of space A, which holds the records */
let host: TestAccount;
/** The account the records are assigned to */
let target: TestAccount;
/** An account with no part in it */
let third: TestAccount;
/** The owner of another space */
let hostB: TestAccount;
/** An assistant in space A */
let helper: TestAccount;

const codes = new Map<string, string>();
const code = (account: TestAccount) => codes.get(account.id) ?? "";

const player = (space: string, id: string, name: string, number?: number) =>
  row(space, id, { name, initials: "x", createdAt: 1, ...(number !== undefined && { number }) });
const addRow = (table: string, record: ReturnType<typeof row>) =>
  db.query(`insert into public.${table} (organizer_id, id, data) values ($1, $2, $3)`, [
    record.organizer_id,
    record.id,
    record.data,
  ]);
const summary = (space: string, id: string, day: string, players: string[]) =>
  row(space, id, {
    day,
    currency: "CNY",
    players: players.map((playerId) => ({ playerId, chipNet: 0 })),
  });
const addCopy = (space: string, gameId: string, playerId: string) =>
  db.query(
    `insert into public.player_game_views (organizer_id, game_id, player_id, data)
     values ($1, $2, $3, $4)`,
    [space, gameId, playerId, JSON.stringify({ gameId, organizerId: space, playerId })],
  );

/** One value a function returns, called as an account. */
async function call<T = string>(
  account: TestAccount | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  return asAccount(db, account, async () => {
    const result = await db.query<{ r: T }>(`select ${sql} as r`, params);
    return result.rows[0]?.r as T;
  });
}

const assign = (record: string, to: string, by: TestAccount | null = host, space = host.space) =>
  call(by, "public.assign_record($1, $2, $3)", [space, record, to]);
/** The ID of the record's current assignment, or one of none, as a page that read it would have */
const NONE = "00000000-0000-0000-0000-000000000000";
const idOf = async (record: string) =>
  (await rows()).find((r) => r.player_id === record)?.id ?? NONE;
const withdrawId = (id: string, by: TestAccount = host, space = host.space) =>
  call(by, "public.withdraw_assignment($1, $2)", [space, id]);
const cancelId = (id: string, by: TestAccount = host, space = host.space) =>
  call(by, "public.cancel_assignment($1, $2)", [space, id]);
/** Withdraws or cancels the record's assignment as a page that has just read it would */
const withdraw = async (record: string, by: TestAccount = host) =>
  withdrawId(await idOf(record), by);
const cancel = async (record: string, by: TestAccount = host) => cancelId(await idOf(record), by);
const confirm = (id: string, by: TestAccount = target) =>
  call(by, "public.confirm_assignment($1)", [id]);
const decline = (id: string, by: TestAccount = target) =>
  call(by, "public.decline_assignment($1)", [id]);
const leave = (id: string, by: TestAccount = target) => call(by, "public.leave_record($1)", [id]);

const lookup = (typed: string, by: TestAccount = host, space = host.space) =>
  asAccount(
    db,
    by,
    async () =>
      (
        await db.query<{ display_name: string; state: string; player_id: string | null }>(
          "select * from public.account_by_code($1, $2)",
          [space, typed],
        )
      ).rows,
  );

interface Mine {
  id: string;
  organizer_id: string;
  status: string;
  host_name: string;
  record_name: string;
  record_number: number | null;
  games: number;
  first_day: string | null;
  last_day: string | null;
  assigned_at: Date;
  confirmed_at: Date | null;
}
const mine = (account: TestAccount = target) =>
  asAccount(
    db,
    account,
    async () => (await db.query<Mine>("select * from public.my_assignments()")).rows,
  );

/** What the tables hold, read past row-level security */
const rows = async () =>
  (
    await db.query<{ id: string; player_id: string; user_id: string; status: string }>(
      "select id, player_id, user_id, status from public.record_assignments order by assigned_at",
    )
  ).rows;
const pendingId = async (record = "p1") => {
  const found = (await rows()).find((r) => r.player_id === record);
  if (!found) throw new Error(`No assignment of ${record}`);
  return found.id;
};
const log = async () =>
  (
    await db.query<{ player_id: string; user_id: string; actor: string; action: string }>(
      "select player_id, user_id, actor, action from public.record_assignment_log order by id",
    )
  ).rows;
const linkOf = async (record: string, space = host.space) =>
  (
    await db.query<{ linked_user_id: string | null }>(
      "select linked_user_id from public.players where organizer_id = $1 and id = $2",
      [space, record],
    )
  ).rows[0]?.linked_user_id;
const copiesRead = (account: TestAccount) =>
  asAccount(
    db,
    account,
    async () =>
      (
        await db.query<{ player_id: string }>(
          "select player_id from public.player_game_views order by game_id",
        )
      ).rows,
  );

/** Assigns p1 to the target and confirms it, and gives the assignment's ID */
async function linked(record = "p1"): Promise<string> {
  expect(await assign(record, code(target))).toBe("assigned");
  const id = await pendingId(record);
  expect(await confirm(id)).toBe("confirmed");
  return id;
}

beforeAll(async () => {
  db = await createTestDatabase();
  host = await signUp(db, "host@example.com", "老王周末德州俱乐部");
  target = await signUp(db, "target@example.com", "阿杰");
  third = await signUp(db, "third@example.com", "路人");
  hostB = await signUp(db, "host-b@example.com", "大刘");
  helper = await signUp(db, "helper@example.com", "帮手");
  await db.query(
    "insert into public.organizer_members (organizer_id, user_id, role) values ($1, $2, 'assistant')",
    [host.space, helper.id],
  );
  const all = await db.query<{ id: string; code: string }>("select id, code from public.profiles");
  for (const { id, code } of all.rows) codes.set(id, code);

  await asAccount(db, host, async () => {
    await addRow("players", player(host.space, "organizer", "老王"));
    await addRow("players", player(host.space, "p1", "阿杰", 1));
    await addRow("players", player(host.space, "p2", "老周", 3));
    await addRow("players", player(host.space, "p3", "小新"));
    for (const id of ["g1", "g2", "g3"]) {
      await addRow("games", row(host.space, id, { status: "settled", createdAt: 1 }));
    }
    await addRow("game_summaries", summary(host.space, "g1", "2026-08-24", ["p1", "p2"]));
    await addRow("game_summaries", summary(host.space, "g2", "2026-11-18", ["p1", "organizer"]));
    await addRow("game_summaries", summary(host.space, "g3", "2026-10-01", ["p2"]));
    await addCopy(host.space, "g1", "p1");
    await addCopy(host.space, "g2", "p1");
    await addCopy(host.space, "g1", "p2");
  });
  await asAccount(db, hostB, async () => {
    await addRow("players", player(hostB.space, "p1", "阿杰"));
  });
});

beforeEach(async () => {
  await db.exec(`
    delete from public.record_assignments;
    delete from public.record_assignment_log;
    update public.players set linked_user_id = null where id <> 'organizer';
  `);
});

describe("looking up an account by its code", () => {
  it("finds it by a code typed in lower case, with spaces and dashes", async () => {
    const typed = code(target).toLowerCase();
    const spaced = ` ${typed.slice(0, 4)} ${typed.slice(4)} `;
    const dashed = `${typed.slice(0, 4)}-${typed.slice(4)}`;
    for (const form of [code(target), typed, spaced, dashed]) {
      expect(await lookup(form), form).toEqual([
        { display_name: "阿杰", state: "available", player_id: null },
      ]);
    }
  });

  it("says the owner's own code, and an assistant's, are of the space", async () => {
    expect(await lookup(code(host))).toEqual([
      { display_name: "老王周末德州俱乐部", state: "own", player_id: null },
    ]);
    expect(await lookup(code(helper))).toEqual([
      { display_name: "帮手", state: "own", player_id: null },
    ]);
  });

  it("finds nothing for a code of no account", async () => {
    expect(await lookup("00000000")).toEqual([]);
    expect(await lookup("")).toEqual([]);
  });

  it("names the record an account has here, waiting or linked", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    expect(await lookup(code(target))).toEqual([
      { display_name: "阿杰", state: "pending", player_id: "p1" },
    ]);
    expect(await confirm(await pendingId())).toBe("confirmed");
    expect(await lookup(code(target))).toEqual([
      { display_name: "阿杰", state: "linked", player_id: "p1" },
    ]);
    // Another space sees the account as free
    expect(await lookup(code(target), hostB, hostB.space)).toEqual([
      { display_name: "阿杰", state: "available", player_id: null },
    ]);
  });

  it("is refused to anyone but the owner of the space", async () => {
    for (const account of [hostB, third, helper, target]) {
      await expect(lookup(code(target), account)).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      asAccount(db, null, () =>
        db.query("select * from public.account_by_code($1, $2)", [host.space, code(target)]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("assigning a record", () => {
  it("refuses in order: the own record, a record not there, no account, the space's own", async () => {
    expect(await assign("organizer", "00000000")).toBe("own-record");
    expect(await assign("organizer", code(target))).toBe("own-record");
    expect(await assign("nobody", "00000000")).toBe("no-record");
    expect(await assign("p1", "00000000")).toBe("no-account");
    expect(await assign("p1", "not a code")).toBe("no-account");
    expect(await assign("p1", code(host))).toBe("own");
    expect(await assign("p1", code(helper))).toBe("own");
    expect(await rows()).toEqual([]);
    expect(await log()).toEqual([]);
  });

  it("waits for the account, and logs it once", async () => {
    expect(await assign("p1", code(target).toLowerCase())).toBe("assigned");
    expect(await rows()).toEqual([
      expect.objectContaining({ player_id: "p1", user_id: target.id, status: "pending" }),
    ]);
    expect(await linkOf("p1")).toBeNull();
    expect(await log()).toEqual([
      { player_id: "p1", user_id: target.id, actor: host.id, action: "assign" },
    ]);
  });

  it("gives a record one account and an account one record in a space", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    // The own check comes before the taken ones
    expect(await assign("p1", code(host))).toBe("own");
    // The record's check comes before the account's
    expect(await assign("p1", code(target))).toBe("record-taken");
    expect(await assign("p1", code(third))).toBe("record-taken");
    expect(await assign("p2", code(target))).toBe("account-taken");
    expect(await rows()).toHaveLength(1);
    expect(await log()).toHaveLength(1);
    // Confirmed, the same holds
    expect(await confirm(await pendingId())).toBe("confirmed");
    expect(await assign("p1", code(third))).toBe("record-taken");
    expect(await assign("p2", code(target))).toBe("account-taken");
    // The account may have a record in another space all the same
    expect(await assign("p1", code(target), hostB, hostB.space)).toBe("assigned");
  });

  it("counts a link set some other way as taken, for the record and for the account", async () => {
    await db.query(
      "update public.players set linked_user_id = $1 where id = 'p3' and organizer_id = $2",
      [third.id, host.space],
    );
    expect(await assign("p3", code(target))).toBe("record-taken");
    expect(await assign("p1", code(third))).toBe("account-taken");
    expect(await lookup(code(third))).toEqual([
      { display_name: "路人", state: "linked", player_id: "p3" },
    ]);
  });

  it("is refused to anyone but the owner, and changes nothing", async () => {
    for (const account of [hostB, third, helper, target]) {
      await expect(assign("p1", code(target), account)).rejects.toMatchObject({ code: "42501" });
    }
    await expect(assign("p1", code(target), null)).rejects.toThrow(/permission denied/);
    expect(await rows()).toEqual([]);
    expect(await log()).toEqual([]);
  });

  it("cannot be written into the table for the own record, even past the functions", async () => {
    await expect(
      db.query(
        "insert into public.record_assignments (organizer_id, player_id, user_id, status) values ($1, 'organizer', $2, 'pending')",
        [host.space, target.id],
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("a request waiting for the account", () => {
  beforeEach(async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
  });

  it("is read by the account, with the host's name, the record and its settled games", async () => {
    expect(await mine()).toEqual([
      expect.objectContaining({
        organizer_id: host.space,
        status: "pending",
        host_name: "老王周末德州俱乐部",
        record_name: "阿杰",
        record_number: 1,
        games: 2,
        first_day: "2026-08-24",
        last_day: "2026-11-18",
        confirmed_at: null,
      }),
    ]);
    const own = await asAccount(
      db,
      target,
      async () =>
        (await db.query<{ player_id: string }>("select player_id from public.record_assignments"))
          .rows,
    );
    expect(own).toEqual([{ player_id: "p1" }]);
  });

  it("shows the host by the name of the owner's profile, as it is now", async () => {
    await db.query("update public.profiles set display_name = '王老板' where id = $1", [host.id]);
    try {
      expect((await mine())[0]?.host_name).toBe("王老板");
    } finally {
      await db.query(
        "update public.profiles set display_name = '老王周末德州俱乐部' where id = $1",
        [host.id],
      );
    }
  });

  it("has no number and no games for a record without them", async () => {
    expect(await withdraw("p1")).toBe("withdrawn");
    expect(await assign("p3", code(target))).toBe("assigned");
    expect(await mine()).toEqual([
      expect.objectContaining({
        record_name: "小新",
        record_number: null,
        games: 0,
        first_day: null,
        last_day: null,
      }),
    ]);
  });

  it("opens nothing of the space to the account yet", async () => {
    await asAccount(db, target, async () => {
      for (const table of ["players", "games", "game_summaries", "player_game_views"]) {
        const n = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
        expect(n.rows[0]?.n, table).toBe(0);
      }
    });
  });

  it("is read by the owner with the account's name and code, and by no one else", async () => {
    const listed = await asAccount(
      db,
      host,
      async () =>
        (
          await db.query<{ player_id: string; status: string; display_name: string; code: string }>(
            "select player_id, status, display_name, code from public.space_assignments($1)",
            [host.space],
          )
        ).rows,
    );
    expect(listed).toEqual([
      { player_id: "p1", status: "pending", display_name: "阿杰", code: code(target) },
    ]);
    const tableRows = (account: TestAccount) =>
      asAccount(
        db,
        account,
        async () => (await db.query("select * from public.record_assignments")).rows,
      );
    expect(await tableRows(host)).toHaveLength(1);
    expect(await tableRows(third)).toEqual([]);
    expect(await tableRows(hostB)).toEqual([]);
    expect(await tableRows(helper)).toEqual([]);
    expect(await mine(third)).toEqual([]);
    for (const account of [hostB, third, helper, target]) {
      await expect(
        asAccount(db, account, () =>
          db.query("select * from public.space_assignments($1)", [host.space]),
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("confirming", () => {
  it("links the record, which opens its copies to the account and to no one else", async () => {
    expect(await copiesRead(target)).toEqual([]);
    const id = await linked();
    expect(await linkOf("p1")).toBe(target.id);
    expect(await copiesRead(target)).toEqual([{ player_id: "p1" }, { player_id: "p1" }]);
    expect(await copiesRead(third)).toEqual([]);
    expect(await mine()).toEqual([
      expect.objectContaining({ id, status: "confirmed", confirmed_at: expect.any(Date) }),
    ]);
    expect((await log()).map((entry) => entry.action)).toEqual(["assign", "confirm"]);
    expect((await log())[1]).toEqual({
      player_id: "p1",
      user_id: target.id,
      actor: target.id,
      action: "confirm",
    });
  });

  it("happens once, and only by the account it is addressed to", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    expect(await confirm(id, third)).toBe("gone");
    expect(await confirm(id, host)).toBe("gone");
    expect(await linkOf("p1")).toBeNull();
    expect(await confirm(id)).toBe("confirmed");
    expect(await confirm(id)).toBe("gone");
    expect((await log()).map((entry) => entry.action)).toEqual(["assign", "confirm"]);
  });

  it("finds nothing once the host has withdrawn", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    expect(await withdraw("p1")).toBe("withdrawn");
    expect(await confirm(id)).toBe("gone");
    expect(await linkOf("p1")).toBeNull();
  });

  it("raises and changes nothing when the record was linked meanwhile", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    await db.query(
      "update public.players set linked_user_id = $1 where id = 'p1' and organizer_id = $2",
      [third.id, host.space],
    );
    await expect(confirm(id)).rejects.toThrow(/linked to an account already/);
    expect((await rows())[0]?.status).toBe("pending");
    expect(await linkOf("p1")).toBe(third.id);
    expect((await log()).map((entry) => entry.action)).toEqual(["assign"]);
  });

  it("is refused to a visitor", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    for (const fn of ["confirm_assignment", "decline_assignment", "leave_record"]) {
      await expect(call(null, `public.${fn}($1)`, [id]), fn).rejects.toThrow(/permission denied/);
    }
  });
});

describe("ending an assignment", () => {
  const ended = async (action: string) => {
    expect(await rows()).toEqual([]);
    expect(await linkOf("p1")).toBeNull();
    expect(await copiesRead(target)).toEqual([]);
    expect(await mine()).toEqual([]);
    expect((await log()).filter((entry) => entry.action === action)).toHaveLength(1);
    // The account and the record are free again
    expect(await assign("p1", code(target))).toBe("assigned");
    expect(await withdraw("p1")).toBe("withdrawn");
    expect(await assign("p1", code(third))).toBe("assigned");
    expect(await withdraw("p1")).toBe("withdrawn");
    expect(await assign("p2", code(target))).toBe("assigned");
  };

  it("by the account declining the request", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    expect(await decline(id, third)).toBe("gone");
    expect(await leave(id)).toBe("gone");
    expect(await decline(id)).toBe("declined");
    expect(await decline(id)).toBe("gone");
    expect((await log()).at(-1)).toEqual({
      player_id: "p1",
      user_id: target.id,
      actor: target.id,
      action: "decline",
    });
    await ended("decline");
  });

  it("by the host withdrawing the request", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    expect(await cancel("p1")).toBe("changed");
    expect(await withdraw("p1")).toBe("withdrawn");
    expect(await withdraw("p1")).toBe("changed");
    expect((await log()).at(-1)).toEqual({
      player_id: "p1",
      user_id: target.id,
      actor: host.id,
      action: "withdraw",
    });
    await ended("withdraw");
  });

  it("by the host cancelling a confirmed one, which unlinks the record", async () => {
    await linked();
    expect(await withdraw("p1")).toBe("changed");
    expect(await linkOf("p1")).toBe(target.id);
    expect(await cancel("p1")).toBe("cancelled");
    expect(await cancel("p1")).toBe("changed");
    expect((await log()).at(-1)).toEqual({
      player_id: "p1",
      user_id: target.id,
      actor: host.id,
      action: "cancel",
    });
    await ended("cancel");
  });

  it("by the account leaving a confirmed one, which unlinks the record", async () => {
    const id = await linked();
    expect(await decline(id)).toBe("gone");
    expect(await leave(id, third)).toBe("gone");
    expect(await linkOf("p1")).toBe(target.id);
    expect(await leave(id)).toBe("left");
    expect(await leave(id)).toBe("gone");
    expect((await log()).at(-1)).toEqual({
      player_id: "p1",
      user_id: target.id,
      actor: target.id,
      action: "leave",
    });
    await ended("leave");
  });

  it("is refused to anyone but the owner on the host's side", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    for (const account of [hostB, third, helper, target]) {
      await expect(withdraw("p1", account)).rejects.toMatchObject({ code: "42501" });
      await expect(cancel("p1", account)).rejects.toMatchObject({ code: "42501" });
    }
    expect(await rows()).toHaveLength(1);
  });

  it("follows the record when the host deletes it", async () => {
    await asAccount(db, host, () => addRow("players", player(host.space, "p9", "临时")));
    expect(await assign("p9", code(target))).toBe("assigned");
    await asAccount(db, host, () => db.query("delete from public.players where id = 'p9'"));
    expect(await rows()).toEqual([]);
    expect(await mine()).toEqual([]);
  });
});

describe("the host's books, while a record is linked", () => {
  it("keep the link when the owner saves the record again or renames it", async () => {
    await linked();
    const saved = player(host.space, "p1", "阿杰哥", 1);
    await asAccount(db, host, async () => {
      // As the app's sync saves a record: every column it sends, the link not among them
      await db.query(
        `insert into public.players (organizer_id, id, data) values ($1, $2, $3)
         on conflict (organizer_id, id) do update
         set organizer_id = excluded.organizer_id, id = excluded.id, data = excluded.data`,
        [saved.organizer_id, saved.id, saved.data],
      );
      await db.query(`update public.players set data = data || '{"name":"阿杰"}' where id = 'p1'`);
      await expect(
        db.query("update public.players set linked_user_id = null where id = 'p1'"),
      ).rejects.toThrow(/permission denied/);
    });
    expect(await linkOf("p1")).toBe(target.id);
  });

  it("cannot be given a link by restoring a backup", async () => {
    await linked();
    const books = {
      players: [
        { ...JSON.parse(player(host.space, "p1", "别人").data), linked_user_id: third.id },
        { ...JSON.parse(player(host.space, "p8", "新人").data), linked_user_id: third.id },
      ],
    };
    await asAccount(db, host, () =>
      db.query("select * from public.restore_books($1, $2)", [host.space, JSON.stringify(books)]),
    );
    expect(await linkOf("p1")).toBe(target.id);
    expect(await linkOf("p8")).toBeNull();
    await db.query("delete from public.players where organizer_id = $1 and id = 'p8'", [
      host.space,
    ]);
  });
});

describe("what no account may do", () => {
  it("write the assignments or read the log, owner or account assigned", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const id = await pendingId();
    for (const account of [host, target]) {
      await asAccount(db, account, async () => {
        await expect(
          db.query(
            "insert into public.record_assignments (organizer_id, player_id, user_id, status) values ($1, 'p2', $2, 'pending')",
            [host.space, target.id],
          ),
        ).rejects.toThrow(/permission denied/);
        await expect(
          db.query(
            "update public.record_assignments set status = 'confirmed', confirmed_at = now() where id = $1",
            [id],
          ),
        ).rejects.toThrow(/permission denied/);
        await expect(
          db.query("delete from public.record_assignments where id = $1", [id]),
        ).rejects.toThrow(/permission denied/);
        await expect(db.query("select * from public.record_assignment_log")).rejects.toThrow(
          /permission denied/,
        );
      });
    }
    expect(await rows()).toEqual([expect.objectContaining({ status: "pending" })]);
  });

  it("as a visitor, read either table or call any of the functions", async () => {
    await asAccount(db, null, async () => {
      for (const table of ["record_assignments", "record_assignment_log"]) {
        await expect(db.query(`select * from public.${table}`), table).rejects.toThrow(
          /permission denied/,
        );
      }
      const id = "00000000-0000-0000-0000-000000000000";
      for (const [sql, params] of [
        ["public.account_by_code($1, 'X')", [host.space]],
        ["public.assign_record($1, 'p1', 'X')", [host.space]],
        ["public.withdraw_assignment($1, $2)", [host.space, id]],
        ["public.cancel_assignment($1, $2)", [host.space, id]],
        ["public.confirm_assignment($1)", [id]],
        ["public.decline_assignment($1)", [id]],
        ["public.leave_record($1)", [id]],
        ["public.space_assignments($1)", [host.space]],
        ["public.my_assignments()", []],
      ] as const) {
        await expect(db.query(`select * from ${sql}`, [...params]), sql).rejects.toThrow(
          /permission denied/,
        );
      }
    });
  });
});

describe("deleting", () => {
  it("an account takes its assignments and links, and leaves the log", async () => {
    const gone = await signUp(db, "gone@example.com", "要走的人");
    const goneCode = (
      await db.query<{ code: string }>("select code from public.profiles where id = $1", [gone.id])
    ).rows[0]?.code;
    expect(await assign("p1", goneCode ?? "")).toBe("assigned");
    expect(await confirm(await pendingId(), gone)).toBe("confirmed");
    expect(await assign("p2", code(target))).toBe("assigned");
    await db.query("delete from auth.users where id = $1", [gone.id]);
    expect(await rows()).toEqual([expect.objectContaining({ player_id: "p2" })]);
    expect(await linkOf("p1")).toBeNull();
    expect((await log()).filter((entry) => entry.user_id === gone.id)).toHaveLength(2);
  });

  it("a space takes its assignments and its log", async () => {
    const owner = await signUp(db, "closing@example.com", "关门的人");
    await asAccount(db, owner, () => addRow("players", player(owner.space, "q1", "阿杰")));
    expect(await assign("q1", code(target), owner, owner.space)).toBe("assigned");
    await db.query("delete from auth.users where id = $1", [owner.id]);
    const left = await db.query<{ n: number }>(
      `select (select count(*) from public.record_assignments where organizer_id = $1)
            + (select count(*) from public.record_assignment_log where organizer_id = $1) as n`,
      [owner.space],
    );
    expect(Number(left.rows[0]?.n)).toBe(0);
    expect(await mine()).toEqual([]);
  });
});

describe("a page left open over a reassignment", () => {
  it("withdraws nothing of another request", async () => {
    expect(await assign("p1", code(target))).toBe("assigned");
    const seen = await idOf("p1");
    expect(await withdrawId(seen)).toBe("withdrawn");
    // Another device assigns the record again, to someone else
    expect(await assign("p1", code(third))).toBe("assigned");
    expect(await withdrawId(seen)).toBe("changed");
    expect(await rows()).toEqual([
      expect.objectContaining({ player_id: "p1", user_id: third.id, status: "pending" }),
    ]);
    expect((await log()).map((entry) => entry.action)).toEqual(["assign", "withdraw", "assign"]);
  });

  it("cancels nothing of another account's link", async () => {
    const seen = await linked();
    expect(await cancelId(seen)).toBe("cancelled");
    expect(await assign("p1", code(third))).toBe("assigned");
    expect(await confirm(await idOf("p1"), third)).toBe("confirmed");
    expect(await cancelId(seen)).toBe("changed");
    expect(await withdrawId(seen)).toBe("changed");
    expect(await linkOf("p1")).toBe(third.id);
    expect(await rows()).toEqual([
      expect.objectContaining({ user_id: third.id, status: "confirmed" }),
    ]);
  });

  it("finds nothing of another space by its ID", async () => {
    expect(await assign("p1", code(target), hostB, hostB.space)).toBe("assigned");
    const theirs = await idOf("p1");
    expect(await withdrawId(theirs)).toBe("changed");
    expect(await withdrawId(theirs, hostB, hostB.space)).toBe("withdrawn");
  });
});

describe("what a host wrote into a record", () => {
  const odd = [
    ["q-fraction", { name: "小数", number: 1.5 }],
    ["q-huge", { name: "很大", number: 1e12 }],
    ["q-text", { name: "文字", number: "12" }],
    ["q-long", { name: "长".repeat(5000), number: 7 }],
  ] as const;

  beforeAll(async () => {
    await asAccount(db, host, async () => {
      for (const [id, data] of odd) {
        await addRow("players", row(host.space, id, { initials: "x", createdAt: 1, ...data }));
      }
    });
  });

  it("cannot fail the account's list, and reaches it within a name's length", async () => {
    for (const [id] of odd) {
      expect(await assign(id, code(target))).toBe("assigned");
      const [request, ...more] = await mine();
      expect(more).toEqual([]);
      // Digits written as text read as the number they are; nothing else is a number
      expect(request?.record_number, id).toBe({ "q-long": 7, "q-text": 12 }[id as string] ?? null);
      expect(request?.record_name.length, id).toBeLessThanOrEqual(30);
      expect(await decline(request?.id ?? "")).toBe("declined");

      expect(await assign(id, code(target))).toBe("assigned");
      expect(await confirm(await idOf(id))).toBe("confirmed");
      expect((await mine())[0]?.status).toBe("confirmed");
      expect(await leave(await idOf(id))).toBe("left");
      expect(await mine()).toEqual([]);
    }
  });

  it("gives days only where a summary's day is written as one", async () => {
    await asAccount(db, host, async () => {
      await addRow("games", row(host.space, "g-odd", { status: "settled", createdAt: 1 }));
      await addRow("game_summaries", {
        ...summary(host.space, "g-odd", "x".repeat(5000), ["q-text"]),
      });
    });
    expect(await assign("q-text", code(target))).toBe("assigned");
    expect(await mine()).toEqual([
      expect.objectContaining({ games: 1, first_day: null, last_day: null }),
    ]);
  });
});

describe("a space being deleted", () => {
  let closing: TestAccount;

  beforeAll(async () => {
    closing = await signUp(db, "closing-later@example.com", "要关门的人");
    await asAccount(db, closing, async () => {
      await addRow("players", player(closing.space, "c1", "阿杰"));
      await addRow("players", player(closing.space, "c2", "老周"));
    });
  });

  const setDeleted = (deleted: boolean) =>
    db.query("update public.organizers set deleted_at = $2 where id = $1", [
      closing.space,
      deleted ? new Date() : null,
    ]);

  it("refuses to assign, hides its requests and refuses to confirm them", async () => {
    expect(await assign("c1", code(target), closing, closing.space)).toBe("assigned");
    const id = (await mine()).find((r) => r.organizer_id === closing.space)?.id ?? "";
    await setDeleted(true);
    try {
      expect(await assign("c2", code(third), closing, closing.space)).toBe("closed");
      expect(await mine()).toEqual([]);
      expect(await confirm(id)).toBe("gone");
      expect(await linkOf("c1", closing.space)).toBeNull();
      // Ending it still works
      expect(await decline(id)).toBe("declined");
    } finally {
      await setDeleted(false);
    }
  });

  it("still lists a record confirmed there, which the account can leave", async () => {
    expect(await assign("c1", code(target), closing, closing.space)).toBe("assigned");
    const id = (await mine())[0]?.id ?? "";
    expect(await confirm(id)).toBe("confirmed");
    await setDeleted(true);
    try {
      expect(await mine()).toEqual([expect.objectContaining({ id, status: "confirmed" })]);
      expect(await leave(id)).toBe("left");
      expect(await linkOf("c1", closing.space)).toBeNull();
    } finally {
      await setDeleted(false);
    }
  });
});
