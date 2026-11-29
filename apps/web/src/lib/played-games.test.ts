import {
  cents,
  type GameSummary,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  playerReport,
  type SummaryPlayer,
} from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import {
  backOf,
  copyShown,
  hostNames,
  hostOf,
  isPlayedFromGames,
  OWN_HOST,
  playedFrom,
  playedGames,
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
