import { cents } from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { hostsOffered, parseView, resultInForce } from "./PlayerResults";
import type { ResultGame } from "./ResultBars";

type Game = ResultGame & { readonly host: string };

const game = (
  id: string,
  host: string,
  blinds: [number, number],
  chips = 1,
  currency: "CNY" | "AUD" = "CNY",
): Game =>
  ({
    id,
    host,
    currency,
    smallBlindChips: blinds[0],
    bigBlindChips: blinds[1],
    chipRatio: { chips, amount: cents(100) },
    startedAt: 0,
    day: "2026-11-01",
    players: [],
  }) as unknown as Game;

const GAMES = [
  game("g1", "me", [5, 10]),
  game("g2", "a", [10, 20]),
  game("g3", "a", [5, 10], 10),
  game("g4", "b", [1, 2]),
  game("g5", "c", [1, 2], 1, "AUD"),
];

const HOSTS = {
  values: ["me", "a", "b", "c"].map((value) => ({ value, label: value, face: value })),
  of: (g: Game) => g.host,
};

const ids = (games: readonly Game[]) => games.map(({ id }) => id);
const none = { ratio: [], blinds: [], host: [] };

describe("hostsOffered", () => {
  it("offers only hosts with a game in the currency shown, in the order given", () => {
    expect(hostsOffered(HOSTS, GAMES, "CNY").map(({ value }) => value)).toEqual(["me", "a", "b"]);
  });

  it("offers none where fewer than two have a game in it", () => {
    expect(hostsOffered(HOSTS, GAMES, "AUD")).toEqual([]);
  });

  it("offers no 我 without a game of the account's own", () => {
    const others = GAMES.filter(({ host }) => host !== "me");
    expect(hostsOffered(HOSTS, others, "CNY").map(({ value }) => value)).toEqual(["a", "b"]);
  });
});

describe("resultInForce", () => {
  it("narrows nothing with nothing lit", () => {
    expect(ids(resultInForce(GAMES, none, "CNY", HOSTS).narrowed)).toEqual([
      "g1",
      "g2",
      "g3",
      "g4",
    ]);
  });

  it("narrows to one host, and offers the blinds and ratios of its games", () => {
    const shown = resultInForce(GAMES, { ...none, host: ["a"] }, "CNY", HOSTS);
    expect(ids(shown.narrowed)).toEqual(["g2", "g3"]);
    expect(shown.offered.blinds.map(({ value }) => value)).toEqual(["5/10", "10/20"]);
    expect(shown.offered.ratios.map(({ value }) => value)).toEqual(["1:100", "10:100"]);
  });

  it("takes two hosts lit as the union of each alone", () => {
    const one = (host: string) =>
      ids(resultInForce(GAMES, { ...none, host: [host] }, "CNY", HOSTS).narrowed);
    const both = ids(resultInForce(GAMES, { ...none, host: ["me", "b"] }, "CNY", HOSTS).narrowed);
    expect(both).toEqual([...one("me"), ...one("b")]);
  });

  it("drops a host with no game in the currency, and blinds the lit hosts do not offer", () => {
    const shown = resultInForce(GAMES, { ...none, host: ["c"], blinds: ["1/2"] }, "CNY", HOSTS);
    expect(shown.host).toEqual([]);
    expect(shown.blinds).toEqual(["1/2"]);
    expect(ids(shown.narrowed)).toEqual(["g4"]);
    const ofA = resultInForce(GAMES, { ...none, host: ["a"], blinds: ["1/2"] }, "CNY", HOSTS);
    expect(ofA.blinds).toEqual([]);
    expect(ids(ofA.narrowed)).toEqual(["g2", "g3"]);
  });

  it("takes two blinds as alternatives, and rows together", () => {
    const shown = resultInForce(GAMES, { ...none, blinds: ["5/10", "1/2"] }, "CNY", HOSTS);
    expect(ids(shown.narrowed)).toEqual(["g1", "g3", "g4"]);
    const both = resultInForce(
      GAMES,
      { ...none, blinds: ["5/10", "1/2"], ratio: ["10:100"] },
      "CNY",
      HOSTS,
    );
    expect(ids(both.narrowed)).toEqual(["g3"]);
  });
});

describe("parseView", () => {
  it("reads the lists kept", () => {
    expect(
      parseView({
        period: "last5",
        currency: "AUD",
        ratio: ["1:100"],
        blinds: [],
        host: ["a", "b"],
      }),
    ).toEqual({ period: "last5", currency: "AUD", ratio: ["1:100"], blinds: [], host: ["a", "b"] });
  });

  it("reads a ratio, blinds or host kept as one value, as before, as a list of one", () => {
    expect(parseView({ period: "last10", ratio: "1:100", blinds: "5/10", host: "me" })).toEqual({
      period: "last10",
      currency: undefined,
      ratio: ["1:100"],
      blinds: ["5/10"],
      host: ["me"],
    });
  });

  it("gives nothing for an unknown period", () => {
    expect(parseView({ period: "forever" })).toBeUndefined();
    expect(parseView(null)).toBeUndefined();
  });
});
