import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  add,
  allocate,
  cents,
  formatMoney,
  InvalidMoneyError,
  multiply,
  negate,
  parseMoney,
  subtract,
  sum,
  toDecimalString,
  tryParseMoney,
  ZERO,
} from "./money";

/** Generates amounts in a sensible range (±100 million cents = ±1 million) */
const arbCents = fc.integer({ min: -100_000_000, max: 100_000_000 }).map(cents);

describe("cents", () => {
  it("accepts integers", () => {
    expect(cents(1250)).toBe(1250);
  });

  it("rejects decimals and non-finite numbers", () => {
    expect(() => cents(12.5)).toThrow(InvalidMoneyError);
    expect(() => cents(Number.NaN)).toThrow(InvalidMoneyError);
    expect(() => cents(Number.POSITIVE_INFINITY)).toThrow(InvalidMoneyError);
  });

  it("normalizes -0 to 0", () => {
    expect(Object.is(cents(-0), 0)).toBe(true);
    expect(Object.is(negate(ZERO), 0)).toBe(true);
  });
});

describe("addition, subtraction and sums", () => {
  it("basic operations", () => {
    expect(add(cents(100), cents(250))).toBe(350);
    expect(subtract(cents(100), cents(250))).toBe(-150);
    expect(sum([cents(1), cents(2), cents(3)])).toBe(6);
    expect(sum([])).toBe(0);
  });

  it("property: a + b - b === a", () => {
    fc.assert(fc.property(arbCents, arbCents, (a, b) => subtract(add(a, b), b) === a));
  });

  it("property: a + (-a) === 0", () => {
    fc.assert(fc.property(arbCents, (a) => add(a, negate(a)) === 0));
  });
});

describe("multiply", () => {
  it("takes a whole result as it is, whatever the rounding", () => {
    for (const mode of ["half-up", "floor", "ceil"] as const) {
      expect(multiply(cents(1000), 3, 10, mode)).toBe(300);
      expect(multiply(cents(10_000), 35, 10, mode)).toBe(35_000);
    }
  });

  it("supports three rounding modes", () => {
    // 1005 × 5% = 50.25
    expect(multiply(cents(1005), 5, 100, "floor")).toBe(50);
    expect(multiply(cents(1005), 5, 100, "ceil")).toBe(51);
    expect(multiply(cents(1005), 5, 100, "half-up")).toBe(50);
  });

  it("rounds an exact half cent away from 0, where the fraction has no exact decimal too", () => {
    // 50.5, 57.5 and 467.5
    expect(multiply(cents(1010), 5, 100, "half-up")).toBe(51);
    expect(multiply(cents(-1010), 5, 100, "half-up")).toBe(-51);
    expect(multiply(cents(100), 23, 40, "half-up")).toBe(58);
    expect(multiply(cents(100), -23, 40, "half-up")).toBe(-58);
    expect(multiply(cents(2550), 11, 60, "half-up")).toBe(468);
  });

  it("rounds down and up by where 0 is for a negative amount, as Math.floor and Math.ceil do", () => {
    expect(multiply(cents(-1005), 5, 100, "floor")).toBe(-51);
    expect(multiply(cents(-1005), 5, 100, "ceil")).toBe(-50);
  });

  it("is exact for large amounts", () => {
    expect(multiply(cents(1_000_000_001), 1, 2, "floor")).toBe(500_000_000);
    expect(multiply(cents(9_000_000_000_000_001), 3, 6, "half-up")).toBe(4_500_000_000_000_001);
  });

  it("rejects a fraction that is not of whole numbers, or is over 0", () => {
    for (const [numerator, denominator] of [
      [0.5, 1],
      [Number.NaN, 1],
      [1, 0],
      [1, -2],
      [1, 1.5],
    ] as const) {
      expect(() => multiply(cents(100), numerator, denominator, "floor")).toThrow(
        InvalidMoneyError,
      );
    }
  });

  it("property: is the fraction worked out in whole numbers, then rounded", () => {
    fc.assert(
      fc.property(
        arbCents,
        fc.integer({ min: -10_000_000, max: 10_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (amount, numerator, denominator) => {
          const product = BigInt(amount) * BigInt(numerator);
          const size = product < 0n ? -product : product;
          const of = BigInt(denominator);
          const sign = product < 0n ? -1 : 1;
          const [down, up] = [size / of, (size + of - 1n) / of].map(Number) as [number, number];
          expect(multiply(amount, numerator, denominator, "half-up")).toBe(
            cents(sign * Number((2n * size + of) / (2n * of))),
          );
          expect(multiply(amount, numerator, denominator, "floor")).toBe(
            cents(sign < 0 ? -up : down),
          );
          expect(multiply(amount, numerator, denominator, "ceil")).toBe(
            cents(sign < 0 ? -down : up),
          );
        },
      ),
    );
  });
});

describe("allocate", () => {
  it("splits $1 between 3 people: 34 / 33 / 33", () => {
    expect(allocate(cents(100), [1, 1, 1])).toEqual([34, 33, 33]);
  });

  it("splits by ratio", () => {
    expect(allocate(cents(1000), [3, 1])).toEqual([750, 250]);
    expect(allocate(cents(5), [0, 1])).toEqual([0, 5]);
  });

  it("works for negative amounts too", () => {
    expect(allocate(cents(-100), [1, 1, 1])).toEqual([-34, -33, -33]);
  });

  it("rejects invalid ratios", () => {
    expect(() => allocate(cents(100), [])).toThrow(InvalidMoneyError);
    expect(() => allocate(cents(100), [0, 0])).toThrow(InvalidMoneyError);
    expect(() => allocate(cents(100), [-1, 2])).toThrow(InvalidMoneyError);
  });

  it("property: parts add up to exactly the total, each within 1 cent of exact", () => {
    fc.assert(
      fc.property(
        arbCents,
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }),
        (total, ratios) => {
          fc.pre(ratios.some((r) => r > 0));
          const shares = allocate(total, ratios);
          const ratioSum = ratios.reduce((a, r) => a + r, 0);
          const sumOk = sum(shares) === total;
          const fairOk = shares.every(
            (s, i) => Math.abs(s - (total * (ratios[i] ?? 0)) / ratioSum) < 1,
          );
          return sumOk && fairOk;
        },
      ),
    );
  });
});

describe("parsing and formatting", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.05", 5],
    ["-3.2", -320],
    ["+7", 700],
    ["1,234.56", 123_456],
    [" $20 ", 2000],
    ["-$20", -2000],
    ["¥88", 8800],
  ])("tryParseMoney(%j) === %d", (input, expected) => {
    expect(tryParseMoney(input)).toBe(expected);
  });

  it.each(["", "abc", "1.234", "1..2", "12.", ".5", "--1"])(
    "tryParseMoney(%j) === null",
    (input) => {
      expect(tryParseMoney(input)).toBeNull();
    },
  );

  it("parseMoney throws on unparseable input", () => {
    expect(() => parseMoney("abc")).toThrow(InvalidMoneyError);
  });

  it("toDecimalString", () => {
    expect(toDecimalString(cents(1250))).toBe("12.50");
    expect(toDecimalString(cents(-5))).toBe("-0.05");
    expect(toDecimalString(ZERO)).toBe("0.00");
  });

  it("property: parse(toDecimalString(x)) === x", () => {
    fc.assert(fc.property(arbCents, (x) => parseMoney(toDecimalString(x)) === x));
  });

  it("formatMoney defaults to AUD", () => {
    expect(formatMoney(cents(1250))).toBe("$12.50");
    expect(formatMoney(cents(-1250))).toBe("-$12.50");
  });

  it("formatMoney shows win/loss signs and drops .00 on whole amounts", () => {
    const opts = { signDisplay: "exceptZero", trimZeroCents: true } as const;
    expect(formatMoney(cents(5000), opts)).toBe("+$50");
    expect(formatMoney(cents(-5050), opts)).toBe("-$50.50");
    expect(formatMoney(ZERO, opts)).toBe("$0");
  });

  it("formatMoney supports CNY", () => {
    expect(formatMoney(cents(8800), { currency: "CNY", locale: "zh-CN" })).toBe("¥88.00");
  });
});
