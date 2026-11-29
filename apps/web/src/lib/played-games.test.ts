import {
  add,
  cents,
  DEFAULT_RAKE_RULE,
  type Game,
  type GameSummary,
  gameSummary,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  playerGameViews,
  playerReport,
  RULE_30,
  type SummaryPlayer,
} from "@holdem-knight/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import {
  backOf,
  copyShown,
  hostNames,
  hostOf,
  isPlayedFromGames,
  OWN_HOST,
  type PlayedGame,
  playedFrom,
  playedGames,
  playedParts,
  playedRow,
  ratioText,
} from "./played-games";

const row = (playerId: string, chipNet: number): SummaryPlayer => ({
  playerId,
  boughtChips: 1000,
  cashedOutChips: 1000 + chipNet / 100,
  chipNet: cents(chipNet),
  share: cents(0),
  insurance: cents(0),
  wage: cents(0),
  tableFee: cents(0),
  total: cents(chipNet),
});

const summary = (id: string, startedAt: number, players: SummaryPlayer[]): GameSummary => ({
  id,
  organizerId: "own-space",
  basis: "b",
  startedAt,
  day: "2026-11-20",
  settledAt: startedAt + 1,
  playedMs: 3_600_000,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: players.length,
  income: { rake: cents(0), insurance: cents(0), wage: cents(0), tableFee: cents(0) },
  difference: cents(0),
  absorbed: cents(0),
  players,
  transfers: [],
});

const copy = (
  space: string,
  gameId: string,
  startedAt: number,
  chipNet: number,
): PlayerGameView => ({
  gameId,
  organizerId: space,
  playerId: "record-1",
  basis: "b",
  startedAt,
  day: "2026-11-21",
  settledAt: startedAt + 1,
  currency: "CNY",
  chipRatio: { chips: 1, amount: cents(100) },
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: 4,
  terms: {},
  difference: cents(0),
  result: row("record-1", chipNet),
  plan: "fewest",
  transfers: [],
});

describe("playedGames", () => {
  const own = [
    summary("g1", 10, [row(ORGANIZER_PLAYER_ID, 5000), row("x", -5000)]),
    // A game the host did not play in is not theirs as a player
    summary("g2", 20, [row("x", 0)]),
  ];
  const copies = [copy("space-a", "g1", 30, -2000), copy("space-b", "g7", 40, 1500)];

  it("keys every game by space and game, the same game ID in two spaces kept apart", () => {
    const games = playedGames(own, copies, new Set());
    expect(games.map(({ id, own: mine }) => [id, mine])).toEqual([
      ["own-space/g1", true],
      ["space-a/g1", false],
      ["space-b/g7", false],
    ]);
    expect(games.map(hostOf)).toEqual([OWN_HOST, "space-a", "space-b"]);
  });

  it("keeps each row as stored, under the organizer's own ID, so one report reads them all", () => {
    const games = playedGames(own, copies, new Set());
    const copied = games.find(({ id }) => id === "space-a/g1");
    expect(copied?.players).toEqual([{ ...copies[0]?.result, playerId: ORGANIZER_PLAYER_ID }]);
    const report = playerReport(games, ORGANIZER_PLAYER_ID, "CNY");
    expect(report.games.map(({ summary: game }) => game.id)).toEqual([
      "space-b/g7",
      "space-a/g1",
      "own-space/g1",
    ]);
    expect(report.result).toBe(5000 - 2000 + 1500);
  });

  it("leaves out a copy of the account's own space", () => {
    const games = playedGames(own, [copy("own-space", "g9", 50, 100)], new Set());
    expect(games.map(({ id }) => id)).toEqual(["own-space/g1"]);
  });

  it("leaves out a copy of the account's own space with no game of its own there", () => {
    const games = playedGames(
      [],
      [copy("own-space", "g9", 50, 100), copies[1] as PlayerGameView],
      new Set(["own-space"]),
    );
    expect(games.map(({ id }) => id)).toEqual(["space-b/g7"]);
  });
});

describe("hostNames", () => {
  it("names a host alone, and two hosts of one name with the record's in brackets", () => {
    const names = hostNames([
      { spaceId: "a", hostName: "老王", recordName: "阿杰" },
      { spaceId: "b", hostName: "大刘", recordName: "阿杰" },
      { spaceId: "e", hostName: "老王", recordName: "杰哥" },
    ]);
    expect([...names]).toEqual([
      ["a", "老王（阿杰）"],
      ["b", "大刘"],
      ["e", "老王（杰哥）"],
    ]);
  });
});

describe("copyShown", () => {
  const assigned = [
    { spaceId: "space-a", status: "confirmed", hostName: "老王", recordName: "阿杰" },
    { spaceId: "space-p", status: "pending", hostName: "小周", recordName: "阿杰" },
    { spaceId: "own-space", status: "confirmed", hostName: "我", recordName: "我" },
  ];
  const copies = [
    copy("space-a", "g1", 1, 100),
    copy("space-p", "g1", 1, 100),
    copy("own-space", "g1", 1, 100),
  ];
  const shown = (spaceId: string, gameId = "g1") =>
    copyShown({
      session: "signed-in",
      assignments: { data: assigned, loading: false },
      copies,
      ownSpaces: new Set(["own-space"]),
      spaceId,
      gameId,
    }).kind;

  it("shows a copy of a space the account holds a confirmed record in", () => {
    expect(shown("space-a")).toBe("shown");
  });

  it("is gone for the account's own space, a pending assignment's and an unknown one", () => {
    expect(shown("own-space")).toBe("gone");
    expect(shown("space-p")).toBe("gone");
    expect(shown("unknown")).toBe("gone");
    expect(shown("space-a", "no-such-game")).toBe("gone");
  });

  it("is reading, then not known offline", () => {
    const base = {
      session: "signed-in" as const,
      ownSpaces: new Set<string>(),
      spaceId: "space-a",
      gameId: "g1",
    };
    expect(
      copyShown({ ...base, assignments: { data: undefined, loading: true }, copies: undefined })
        .kind,
    ).toBe("reading");
    expect(
      copyShown({ ...base, assignments: { data: null, loading: false }, copies: undefined }).kind,
    ).toBe("offline");
    expect(
      copyShown({ ...base, assignments: { data: assigned, loading: false }, copies: null }).kind,
    ).toBe("offline");
    expect(
      copyShown({
        ...base,
        session: "signed-out",
        assignments: { data: assigned, loading: false },
        copies,
      }).kind,
    ).toBe("gone");
  });

  it("names a host with no name by the word for a host", () => {
    const result = copyShown({
      session: "signed-in",
      assignments: {
        data: [{ spaceId: "space-a", status: "confirmed", hostName: " ", recordName: "阿杰" }],
        loading: false,
      },
      copies,
      ownSpaces: new Set(),
      spaceId: "space-a",
      gameId: "g1",
    });
    expect(result.kind === "shown" && result.host).toBe(t.ui.roleSwitch.host);
  });
});

describe("ratioText", () => {
  it("writes chips to one point as the bar does", () => {
    expect(ratioText({ chips: 1, amount: cents(100) })).toBe("1 : 1");
    expect(ratioText({ chips: 10, amount: cents(100) })).toBe("10 : 1");
  });
});

describe("where the page of another host's game leads back to", () => {
  it("keeps 牌局 from the search, and nothing else", () => {
    expect(playedFrom({ from: "games" })).toEqual({ from: "games" });
    expect(playedFrom({ from: "me" })).toEqual({});
    expect(playedFrom({ from: "GAMES" })).toEqual({});
    expect(playedFrom({ from: ["games"] })).toEqual({});
    expect(playedFrom({ from: 1 })).toEqual({});
    expect(playedFrom({})).toEqual({});
    expect(playedFrom({ from: "games", other: "x" })).toEqual({ from: "games" });
  });

  it("leads to 牌局 when opened from it, and to 我的 otherwise", () => {
    expect(backOf({ from: "games" })).toEqual({
      to: "/",
      label: t.game.transfers.backToTheMainView,
    });
    expect(backOf({})).toEqual({ to: "/me", label: t.me.income.back });
    expect(backOf(playedFrom({ from: "anything" }))).toEqual({
      to: "/me",
      label: t.me.income.back,
    });
  });

  it("counts as the Games tab only for that page opened from 牌局", () => {
    const page = "/me/games/space/g1";
    expect(isPlayedFromGames(page, { from: "games" })).toBe(true);
    expect(isPlayedFromGames(page, {})).toBe(false);
    expect(isPlayedFromGames(page, { from: "me" })).toBe(false);
    expect(isPlayedFromGames(page, undefined)).toBe(false);
    expect(isPlayedFromGames(page, null)).toBe(false);
    expect(isPlayedFromGames("/me", { from: "games" })).toBe(false);
    expect(isPlayedFromGames("/games/g1/settlement", { from: "games" })).toBe(false);
  });
});

describe("playedParts", () => {
  const MIN = 60_000;
  const SETTLED_AT = 600 * MIN;
  const clock = { now: SETTLED_AT, minuteOfDay: () => 0 };
  let next = 0;
  const entry = (
    type: "buy_in" | "cash_out",
    playerId: string,
    minute: number,
    chips: number,
  ): LedgerEvent => ({
    id: `e${++next}`,
    organizerId: "own-space",
    gameId: "g",
    occurredAt: minute * MIN,
    type,
    playerId,
    chips,
  });
  /**
   * Wages, a table fee and insurance taken by C, B let off the wage and 30 chips too many off the
   * table split by win or loss; the host plays in their own seat.
   */
  const settled: Game = {
    id: "g",
    organizerId: "own-space",
    currency: "CNY",
    smallBlindChips: 5,
    bigBlindChips: 10,
    chipRatio: { chips: 1, amount: cents(100) },
    buyInBigBlinds: 100,
    handChips: 1000,
    status: "settled",
    createdAt: 0,
    settledAt: SETTLED_AT,
    timer: { elapsedMs: SETTLED_AT, runs: [{ from: 0, to: SETTLED_AT }] },
    timeZone: "Asia/Shanghai",
    wage: { hourly: cents(6000) },
    tableFee: { amount: cents(5000), minMinutes: 90 },
    insurance: RULE_30,
    insuranceOwner: "c",
    imbalanceHandling: "split",
    waivedCharges: [{ playerId: "b", kind: "wage", part: "base" }],
  };
  const events = [
    entry("buy_in", "a", 0, 1000),
    entry("buy_in", "b", 0, 1000),
    entry("buy_in", "c", 0, 1000),
    entry("buy_in", ORGANIZER_PLAYER_ID, 0, 1000),
    entry("buy_in", INSURANCE_PLAYER_ID, 0, 1000),
    entry("cash_out", "b", 100, 800),
    entry("cash_out", "c", 90, 700),
    entry("cash_out", ORGANIZER_PLAYER_ID, 100, 870),
    entry("cash_out", INSURANCE_PLAYER_ID, 130, 1200),
    entry("cash_out", "a", 120, 1460),
  ];
  const summary = gameSummary(settled, events, { clock, day: "2026-11-21" });
  const names = new Map([
    ["a", "阿安"],
    ["b", "小白"],
    ["c", "陈晨"],
    [ORGANIZER_PLAYER_ID, "老王"],
  ]);
  // Each player's copy, as another host's game the account read
  const copies = playerGameViews(settled, summary, { events, clock }, names).map((view) => ({
    ...view,
    organizerId: `space-${view.playerId}`,
  }));
  const games = playedGames([summary], copies, new Set(["own-space"]), [settled]);
  const sum = (parts: readonly { amount: number }[]) =>
    parts.reduce((all, { amount }) => all + amount, 0);

  it("spells out every part of a played game, and the parts add up to its total", () => {
    expect(games).toHaveLength(4);
    for (const game of games) {
      const row = playedRow(game);
      expect(row.total).toBe(game.players[0]?.total);
      // With nothing to spell out, the chips are the whole of it
      const seat = game.players[0];
      expect(
        row.parts.length > 0 ? sum(row.parts) : seat && add(seat.chipNet, seat.insurance),
      ).toBe(row.total);
      // Never a part of 0
      expect(row.parts.every(({ amount }) => amount !== 0)).toBe(true);
    }
  });

  it("counts the insurance owner's result in its chips, and takes the charges off as costs", () => {
    const game = games.find(({ spaceId }) => spaceId === "space-c") as PlayedGame;
    const c = playedRow(game);
    // Its share of the split is 0, and left out; the insurance has no part of its own
    expect(c.parts.map(({ key }) => key)).toEqual(["play", "wage", "tableFee"]);
    const amounts = Object.fromEntries(c.parts.map(({ key, amount }) => [key, amount]));
    const seat = game.players[0] as SummaryPlayer;
    expect(seat.insurance).toBeGreaterThan(0);
    expect(amounts.play).toBe(seat.chipNet + seat.insurance);
    expect(amounts.wage).toBeLessThan(0);
    expect(amounts.tableFee).toBeLessThan(0);
    expect(sum(c.parts)).toBe(c.total);
  });

  it("leaves out a charge the player was let off", () => {
    const b = playedRow(games.find(({ spaceId }) => spaceId === "space-b") as PlayedGame);
    expect(b.parts).toEqual([
      { key: "play", amount: -20000 },
      { key: "tableFee", amount: -5000 },
    ]);
    expect(b.total).toBe(-25000);
    // A wins, and takes its share of the 30 chips too many off the table
    const a = playedRow(games.find(({ spaceId }) => spaceId === "space-a") as PlayedGame);
    expect(a.parts.map(({ key }) => key)).toEqual(["play", "shared", "wage", "tableFee"]);
    expect(sum(a.parts)).toBe(a.total);
  });

  it("spells out an own game's row of the host's seat, which takes no insurance", () => {
    const own = playedRow(games.find((game) => game.own) as PlayedGame);
    // Its play alone: the charges and the insurance are the host's income, not its seat's
    expect(own).toMatchObject({ total: -13000, parts: [], open: { pay: true, receive: true } });
  });

  it("lists the account's own games alone as played rows, with no other host's to read", () => {
    // 我的's Player face of an account no other host has assigned a record to
    const [own, ...rest] = playedGames([summary], [], new Set(["own-space"]), [settled]);
    expect(rest).toEqual([]);
    const seat = summary.players.find(({ playerId }) => playerId === ORGANIZER_PLAYER_ID);
    expect(own && playedRow(own)).toMatchObject({
      total: seat?.total,
      options: ["insurance", "wage", "tableFee"],
      open: { pay: true, receive: true },
      opens: { own: true, gameId: "g" },
    });
  });

  it("has nothing to spell out where the chips are the whole of it", () => {
    expect(playedParts(row("x", 35000))).toEqual({ total: 35000, parts: [] });
    expect(playedParts(row("x", 0))).toEqual({ total: 0, parts: [] });
    const charged = { ...row("x", 160000), wage: cents(3000), total: cents(157000) };
    expect(playedParts(charged).parts).toEqual([
      { key: "play", amount: 160000 },
      { key: "wage", amount: -3000 },
    ]);
  });

  it("counts a player's insurance result in what the chips came to, so the parts still add up", () => {
    // 阿杰 loses ¥50 in chips, wins ¥20 on the insurance, takes ¥2.05 of a split and pays both charges
    const taken = {
      ...row("x", -5000),
      insurance: cents(2000),
      share: cents(205),
      wage: cents(12000),
      tableFee: cents(5000),
      total: cents(-19795),
    };
    expect(playedParts(taken)).toEqual({
      total: -19795,
      parts: [
        { key: "play", amount: -3000 },
        { key: "shared", amount: 205 },
        { key: "wage", amount: -12000 },
        { key: "tableFee", amount: -5000 },
      ],
    });
    // An insurance result that evens out the chips leaves nothing of them
    const evened = { ...row("x", -2000), insurance: cents(2000), wage: cents(1000) };
    expect(playedParts({ ...evened, total: cents(-1000) }).parts).toEqual([
      { key: "wage", amount: -1000 },
    ]);
  });

  it("spells out parts that add up to the total, whatever the row holds", () => {
    const amount = fc.integer({ min: -10_000_000, max: 10_000_000 });
    const charge = fc.integer({ min: 0, max: 1_000_000 });
    fc.assert(
      fc.property(
        amount,
        amount,
        amount,
        charge,
        charge,
        (chipNet, insurance, share, wage, fee) => {
          const total = cents(chipNet + insurance + share - wage - fee);
          const seat: SummaryPlayer = {
            ...row("x", chipNet),
            insurance: cents(insurance),
            share: cents(share),
            wage: cents(wage),
            tableFee: cents(fee),
            total,
          };
          const { parts } = playedParts(seat);
          expect(parts.some(({ key }) => (key as string) === "insurance")).toBe(false);
          expect(parts.length > 0 ? sum(parts) : chipNet + insurance).toBe(total);
        },
      ),
    );
  });

  it("names the options it was played under, never the rake", () => {
    const own = games.find((game) => game.own);
    expect(own?.options).toEqual(["insurance", "wage", "tableFee"]);
    const raked = copy("space-r", "g", 1, 100);
    const [game] = playedGames(
      [],
      [
        {
          ...raked,
          terms: { rake: DEFAULT_RAKE_RULE, tableFee: { amount: cents(100), minMinutes: 0 } },
        },
      ],
      new Set(),
    );
    expect(game?.options).toEqual(["tableFee"]);
  });
});

describe("the open transfers of a played game", () => {
  const transfer = (
    direction: "pay" | "receive",
    done: boolean,
    bad?: true,
  ): PlayerGameView["transfers"][number] => ({
    direction,
    amount: cents(100),
    with: "organizer",
    done,
    ...(bad && { bad }),
  });
  const openOf = (transfers: PlayerGameView["transfers"]) =>
    playedGames([], [{ ...copy("s", "g", 1, 100), transfers }], new Set())[0]?.open;

  it("marks a transfer to pay or to receive not done, a bad debt still to pay", () => {
    expect(openOf([transfer("pay", false)])).toEqual({ pay: true, receive: false });
    expect(openOf([transfer("receive", false)])).toEqual({ pay: false, receive: true });
    expect(openOf([transfer("pay", false, true)])).toEqual({ pay: true, receive: false });
    expect(openOf([transfer("pay", true), transfer("receive", true)])).toEqual({
      pay: false,
      receive: false,
    });
  });

  it("reads an own game's from the transfers its host's seat is part of", () => {
    const own = {
      ...summary("g1", 10, [row(ORGANIZER_PLAYER_ID, 5000), row("x", -5000)]),
      transfers: [
        { from: "x", to: ORGANIZER_PLAYER_ID, amount: cents(5000), done: false },
        { from: "y", to: "z", amount: cents(100), done: false },
      ],
    };
    expect(playedGames([own], [], new Set())[0]?.open).toEqual({ pay: false, receive: true });
  });
});
