import { cents } from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import {
  type Filtered,
  filterRows,
  inForce,
  matchesAny,
  matchesFilter,
  readChoices,
  toggled,
} from "./income-filter";

const game = (
  blinds: [number, number],
  chips: number,
  currency: Filtered["currency"] = "CNY",
): Filtered => ({
  currency,
  smallBlindChips: blinds[0],
  bigBlindChips: blinds[1],
  chipRatio: { chips, amount: cents(100) },
});

describe("filterRows", () => {
  it("offers a kind only with two values or more in the currency", () => {
    const games = [game([5, 10], 1), game([10, 20], 1), game([5, 10], 10, "AUD")];
    expect(filterRows(games, "CNY")).toEqual({
      ratios: [],
      blinds: [
        { value: "5/10", name: "5 / 10" },
        { value: "10/20", name: "10 / 20" },
      ],
    });
    expect(filterRows(games, "AUD")).toEqual({ ratios: [], blinds: [] });
    expect(filterRows(games, "all").ratios.map(({ value }) => value)).toEqual(["1:100", "10:100"]);
  });
});

describe("inForce", () => {
  const offered = [{ value: "5/10" }, { value: "10/20" }];

  it("keeps the values kept that are offered, in the order offered", () => {
    expect(inForce(["10/20", "5/10"], offered)).toEqual(["5/10", "10/20"]);
    expect(inForce(["10/20", "1/2"], offered)).toEqual(["10/20"]);
  });

  it("has none for nothing kept, or nothing offered", () => {
    expect(inForce(undefined, offered)).toEqual([]);
    expect(inForce([], offered)).toEqual([]);
    expect(inForce(["5/10"], [])).toEqual([]);
  });
});

describe("matchesAny and matchesFilter", () => {
  const games = [game([5, 10], 1), game([10, 20], 1), game([10, 20], 10), game([5, 10], 1, "AUD")];
  const shown = (filter: Parameters<typeof matchesFilter>[1]) =>
    games.flatMap((g, i) => (matchesFilter(g, filter) ? [i] : []));

  it("narrows nothing with none chosen", () => {
    expect(matchesAny([], "x")).toBe(true);
    expect(matchesAny(undefined, "x")).toBe(true);
    expect(shown({ currency: "CNY" })).toEqual([0, 1, 2]);
    expect(shown({ currency: "CNY", ratio: [], blinds: [] })).toEqual([0, 1, 2]);
  });

  it("narrows to one value chosen", () => {
    expect(shown({ currency: "CNY", blinds: ["5/10"] })).toEqual([0]);
    expect(shown({ currency: "CNY", ratio: ["10:100"] })).toEqual([2]);
  });

  it("takes two values of a row as alternatives, and combines rows", () => {
    expect(shown({ currency: "CNY", blinds: ["5/10", "10/20"] })).toEqual([0, 1, 2]);
    expect(shown({ currency: "CNY", ratio: ["1:100", "10:100"], blinds: ["10/20"] })).toEqual([
      1, 2,
    ]);
    expect(shown({ currency: "CNY", ratio: ["10:100"], blinds: ["5/10"] })).toEqual([]);
  });
});

describe("readChoices", () => {
  it("reads a list, and one value kept as before as a list of one", () => {
    expect(readChoices(["5/10", "10/20"])).toEqual(["5/10", "10/20"]);
    expect(readChoices("5/10")).toEqual(["5/10"]);
  });

  it("drops what is not text", () => {
    expect(readChoices(undefined)).toEqual([]);
    expect(readChoices(5)).toEqual([]);
    expect(readChoices(["5/10", 3, null])).toEqual(["5/10"]);
  });
});

describe("toggled", () => {
  const offered = ["a", "b", "c"];

  it("lights a value with the others, in the order offered, and puts a lit one out", () => {
    expect(toggled([], "b", offered)).toEqual(["b"]);
    expect(toggled(["c"], "a", offered)).toEqual(["a", "c"]);
    expect(toggled(["a", "c"], "a", offered)).toEqual(["c"]);
  });

  it("drops a value that is no longer offered", () => {
    expect(toggled(["x", "a"], "b", offered)).toEqual(["a", "b"]);
  });
});
