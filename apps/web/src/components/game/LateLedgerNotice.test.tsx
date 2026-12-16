/** @vitest-environment jsdom */

/**
 * A settled game whose books no longer give a result (ADR 0049): its settlement page says why and
 * has the button that opens the results again, in place of results it cannot show.
 */
import { cents, type Game } from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

const save = vi.fn(async (_: Game) => undefined);
vi.mock("@/data", () => ({
  organizerNameOf: () => "老王",
  repository: {
    games: { save: (game: Game) => save(game) },
    gameSummaries: { remove: async () => undefined },
    playerViews: { remove: async () => undefined },
  },
}));

const { LateLedgerNotice } = await import("./LateLedgerNotice");
const { SettlementSummary } = await import("./SettlementSummary");

// jsdom lays nothing out
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// Nor has it the dialog's own way of opening
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};

beforeEach(() => save.mockClear());
afterEach(cleanup);

const game: Game = {
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 10, amount: cents(100) },
  status: "settled",
  createdAt: 1,
  settledAt: 2,
};
const marked: Game = { ...game, doneTransfers: [{ from: "a", to: "b", amount: cents(100) }] };
const names = new Map([
  ["a", "王芳"],
  ["b", "赵磊"],
]);

type Props = Parameters<typeof LateLedgerNotice>[0];
const notice = (of: Game, hurdle: Props["hurdle"]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LateLedgerNotice
        game={of}
        events={[]}
        hurdle={hurdle}
        nameOf={(id) => names.get(id) ?? id}
      />
    </QueryClientProvider>,
  );
const editButton = () => screen.getByRole("button", { name: t.gamePages.settlement.editResult });

describe("LateLedgerNotice", () => {
  it("says what is in the way: chips over or short in the game's money, or who is at the table", () => {
    notice(game, { kind: "difference", chips: 10_000 });
    expect(screen.getByRole("status").textContent).toContain("筹码多了 ¥1,000。");
    cleanup();
    notice(game, { kind: "difference", chips: -10_000 });
    expect(screen.getByRole("status").textContent).toContain("筹码少了 ¥1,000。");
    cleanup();
    notice(game, { kind: "seated", playerIds: ["a", "b"] });
    expect(screen.getByRole("status").textContent).toContain("还有 2 人在桌：王芳、赵磊。");
  });

  it("opens the results again", async () => {
    notice(game, { kind: "difference", chips: 100 });
    fireEvent.click(editButton());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const { settledAt: _, ...rest } = game;
    expect(save).toHaveBeenCalledWith({ ...rest, status: "settling" });
  });

  it("asks first where transfers have been marked, whose marks go", async () => {
    notice(marked, { kind: "difference", chips: 100 });
    fireEvent.click(editButton());
    expect(
      screen.getByText(t.gamePages.settlement.transfersHaveBeenMarkedDeleteThose),
    ).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t.common.ok }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty("doneTransfers");
  });
});

describe("the difference on a settled game's settlement page", () => {
  const summary = (of: Game) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettlementSummary game={of} ledger={[]} difference={500} onLocked={() => undefined} />
      </QueryClientProvider>,
    );

  it("does not ask for a choice that cannot be made until the results are opened", () => {
    summary(game);
    expect(screen.queryByText(t.game.settlementSummary.chooseHowToHandleIt)).toBeNull();
    cleanup();
    summary({ ...game, imbalanceHandling: "ignore" });
    expect(screen.getByText(t.game.settlementSummary.leaveAsIs)).toBeTruthy();
  });
});
