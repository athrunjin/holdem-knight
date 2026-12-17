/** @vitest-environment jsdom */
import { tryParseMoney } from "@holdem-knight/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { numberTyped, selectOnFocus } from "./number-input";

describe("selectOnFocus", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("selects a field that still has focus, and leaves one that lost it", () => {
    vi.useFakeTimers();
    const first = document.createElement("input");
    const second = document.createElement("input");
    document.body.append(first, second);
    const select = vi.spyOn(first, "select");
    first.focus();
    selectOnFocus(first);
    second.focus();
    selectOnFocus(second);
    vi.runAllTimers();
    // The first field lost focus before its turn, so it is not selected, nor focused again
    expect(select).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(second);
  });
});

describe("numberTyped", () => {
  it("lets through digits alone for a whole number", () => {
    expect(numberTyped("1,000", true)).toBe("1000");
    expect(numberTyped("-12.5a", true)).toBe("125");
  });

  it("lets a decimal point through otherwise, and no minus sign or letter", () => {
    expect(numberTyped("-1a.5x", false)).toBe("1.5");
    expect(numberTyped("2.50", false)).toBe("2.50");
  });

  it("reads a comma as a decimal point, unless it sets thousands apart", () => {
    expect(numberTyped("25,50", false)).toBe("25.50");
    expect(numberTyped("25,5", false)).toBe("25.5");
    expect(numberTyped("1200,50", false)).toBe("1200.50");
    expect(numberTyped("1,200", false)).toBe("1200");
    expect(numberTyped("1,234,567", false)).toBe("1234567");
    expect(numberTyped("¥1,200.50", false)).toBe("1200.50");
    expect(numberTyped("1.200,50", false)).toBe("1200.50");
    // Never 125: no thousands follow a 0
    expect(numberTyped("0,125", false)).toBe("0.125");
  });

  it("reads the marks of a Chinese keyboard as its own", () => {
    expect(numberTyped("25。50", false)).toBe("25.50");
    expect(numberTyped("1，200", false)).toBe("1200");
  });

  it("leaves what reads as no one number to be marked as not valid", () => {
    expect(tryParseMoney(numberTyped("1,23,45", false))).toBeNull();
    expect(tryParseMoney(numberTyped("1,2000", false))).toBeNull();
  });
});
