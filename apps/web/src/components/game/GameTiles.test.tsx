/** @vitest-environment jsdom */

/**
 * The chip balance box: out of balance, the word for which way stands before the figure, set
 * apart by a space in English and by a margin in Chinese.
 */
import { cents } from "@holdem-knight/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/en";
import { zh } from "@/i18n/zh";

// jsdom lays nothing out: a range measures as nothing, as an element does there
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// The catalog in use, switched by each test: the box reads its words as it is drawn
const catalog = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/i18n", async (original) => ({
  ...(await original<typeof import("@/i18n")>()),
  t: catalog.current,
}));
vi.mock("@/data", () => ({ organizerNameOf: () => "" }));

const switchCatalog = (messages: object) => {
  for (const key of Object.keys(catalog.current)) delete catalog.current[key];
  Object.assign(catalog.current, messages);
};

// Filled before the box is loaded, as what it loads reads the catalog at once
switchCatalog(zh);
const { BalanceTile } = await import("./GameTiles");

afterEach(cleanup);

// Ten chips to ¥1, so 30 chips are ¥3
const game = {
  chipRatio: { chips: 10, amount: cents(100) },
  currency: "CNY" as const,
  handChips: 10000,
};

const figureOf = (word: string) => screen.getByText(word).parentElement;

describe("the chip balance box out of balance", () => {
  it("reads short ¥3 and over ¥3 in English, the word and the figure two words", () => {
    switchCatalog(en);
    render(<BalanceTile game={game} balanceChips={-30} />);
    expect(figureOf("short")?.textContent).toBe("short ¥3");
    cleanup();
    render(<BalanceTile game={game} balanceChips={30} />);
    expect(figureOf("over")?.textContent).toBe("over ¥3");
  });

  it("keeps the Chinese word against the figure, set apart by a quarter of its type size", () => {
    switchCatalog(zh);
    render(<BalanceTile game={game} balanceChips={-30} />);
    expect(figureOf("少")?.textContent).toBe("少¥3");
    expect(screen.getByText("少").className).toBe("mr-[0.25em]");
  });
});
