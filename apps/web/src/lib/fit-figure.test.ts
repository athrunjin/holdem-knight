import { cents } from "@holdem-knight/core";
import { describe, expect, it } from "vitest";
import { LANGUAGES } from "@/i18n";
import { figureForms, fitFigure } from "./fit-figure";

const zh = LANGUAGES.zh.catalog.lib.currency.shortUnits;
const en = LANGUAGES.en.catalog.lib.currency.shortUnits;

describe("figureForms", () => {
  it("writes a long figure whole, then without its cents, then by 万 or by M", () => {
    expect(figureForms(cents(125000230), "CNY", "exceptZero", zh)).toEqual([
      "+¥1,250,002.30",
      "+¥1,250,002",
      "+¥125万",
    ]);
    expect(figureForms(cents(125000230), "CNY", "exceptZero", en)).toEqual([
      "+¥1,250,002.30",
      "+¥1,250,002",
      "+¥1.2M",
    ]);
  });

  it("drops what is under each step toward zero, so it never reads more than the amount", () => {
    // 1.99万 and 19.99K read as 1.9万 and 19.9K, never 2万 or 20K
    expect(figureForms(cents(1999999), "CNY", "auto", zh)).toEqual([
      "¥19,999.99",
      "¥19,999",
      "¥1.9万",
    ]);
    expect(figureForms(cents(1999999), "CNY", "auto", en).at(-1)).toBe("¥19.9K");
    // A loss toward zero too, with its minus
    expect(figureForms(cents(-500210), "CNY", "exceptZero", zh)).toEqual(["-¥5,002.10", "-¥5,002"]);
    expect(figureForms(cents(-500210), "CNY", "exceptZero", en)).toEqual([
      "-¥5,002.10",
      "-¥5,002",
      "-¥5K",
    ]);
  });

  it("uses the larger unit a figure reaches, and none under the smaller", () => {
    expect(figureForms(cents(12345678900), "CNY", "exceptZero", zh).at(-1)).toBe("+¥1.2亿");
    expect(figureForms(cents(12345678900), "CNY", "exceptZero", en).at(-1)).toBe("+¥123.4M");
    expect(figureForms(cents(999999), "CNY", "auto", zh)).toEqual(["¥9,999.99", "¥9,999"]);
    expect(figureForms(cents(100000000000), "CNY", "auto", zh).at(-1)).toBe("¥10亿");
    expect(figureForms(cents(100000000000), "CNY", "auto", en).at(-1)).toBe("¥1,000M");
  });

  it("leaves out a step that writes the same as the one before, or nothing of the amount", () => {
    expect(figureForms(cents(3500), "CNY", "exceptZero", zh)).toEqual(["+¥35"]);
    expect(figureForms(cents(30), "CNY", "auto", zh)).toEqual(["¥0.30"]);
    expect(figureForms(cents(0), "CNY", "exceptZero", zh)).toEqual(["¥0"]);
    expect(figureForms(cents(125000000), "AUD", "exceptZero", en)).toEqual([
      "+$1,250,000",
      "+$1.2M",
    ]);
  });
});

describe("fitFigure", () => {
  // The forms of +¥1,250,002.30 at 15px, as wide as fourteen, eleven and seven figures
  const widths = [122, 96, 62];
  const fitIn = (room: number) => fitFigure(widths, room, { max: 15, min: 12 });

  it("keeps the whole figure at its size where it fits", () => {
    expect(fitIn(130)).toEqual({ form: 0, size: 15 });
  });

  it("shrinks its type first, by half pixels, down to the smallest size", () => {
    expect(fitIn(110)).toEqual({ form: 0, size: 13.5 });
    expect(fitIn(98)).toEqual({ form: 0, size: 12 });
  });

  it("then leaves out the cents, and then shortens it", () => {
    expect(fitIn(97)).toEqual({ form: 1, size: 15 });
    expect(fitIn(80)).toEqual({ form: 1, size: 12.5 });
    expect(fitIn(76)).toEqual({ form: 2, size: 15 });
    expect(fitIn(55)).toEqual({ form: 2, size: 13 });
  });

  it("gives the shortest at the smallest size where nothing fits", () => {
    expect(fitIn(20)).toEqual({ form: 2, size: 12 });
  });

  it("keeps what does not grow with the type out of the room", () => {
    expect(fitFigure([200], 236, { max: 12, min: 10, fixed: 36 })).toEqual({ form: 0, size: 12 });
    expect(fitFigure([200, 150], 220, { max: 12, min: 10, fixed: 36 })).toEqual({
      form: 0,
      size: 11,
    });
  });
});
