import { BUILT_IN_RULES } from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { zh } from "@/i18n/zh";
import { BUILT_IN_TABLES } from "./built-in-tables";

describe("the odds tables built in", () => {
  it("are named in the language in use, each by the odds of one out", () => {
    for (const { id, rule } of BUILT_IN_RULES) {
      const odds = (rule.oddsHundredths[0] ?? 0) / 100;
      expect(zh.insurance.builtInTables[id]).toBe(`1 赔 ${odds}`);
      expect(en.insurance.builtInTables[id]).toBe(`${odds} to 1`);
    }
  });

  it("keep their odds, in the order of the menu", () => {
    expect(BUILT_IN_TABLES.map(({ id, name, rule }) => ({ id, name, rule }))).toEqual(
      BUILT_IN_RULES.map(({ id, rule }) => ({ id, name: zh.insurance.builtInTables[id], rule })),
    );
  });
});
