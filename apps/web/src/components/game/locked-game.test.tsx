/** @vitest-environment jsdom */

/**
 * A game holding records from a newer version (ADR 0061): its line says its figures may be
 * incomplete, and its settlement page shows how a chip difference is handled as words, not a menu.
 */
import { cents, type Game } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

// jsdom lays nothing out
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/data", () => ({
  organizerNameOf: () => "老王",
  booksInUse: () => ({ repository: {} }),
  useOnline: () => true,
  repository: {},
}));

const { SettlementSummary } = await import("./SettlementSummary");
const { LockedGameLine } = await import("@/components/layout/SetAsideNotice");

afterEach(cleanup);

const game: Game = {
  id: "f1",
  organizerId: "space",
  currency: "CNY",
  smallBlindChips: 50,
  bigBlindChips: 100,
  chipRatio: { chips: 10, amount: cents(100) },
  handChips: 10000,
  status: "settling",
  createdAt: 1,
};

const summary = (editable?: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SettlementSummary
        game={game}
        ledger={[]}
        difference={500}
        onLocked={() => undefined}
        {...(editable !== undefined && { editable })}
      />
    </QueryClientProvider>,
  );

describe("a locked game's settlement page", () => {
  it("shows how the difference is handled as words, with no menu to choose from", () => {
    summary();
    const withMenu = screen.queryAllByRole("button").length;
    cleanup();
    summary(false);
    // The menu's one button is gone; the words stand in its place, as text
    expect(screen.queryAllByRole("button")).toHaveLength(withMenu - 1);
    const words = screen.getByText(t.game.settlementSummary.chooseHowToHandleIt);
    expect(words.closest("button")).toBeNull();
  });
});

describe("the line under a locked game's header", () => {
  it("says the figures may be incomplete", () => {
    render(<LockedGameLine />);
    expect(screen.getByText(t.shell.setAside.lockedGame).textContent).toBe(
      "这一局有新版本的记录，这里的数字可能不全，更新后才能继续记账。",
    );
  });
});
