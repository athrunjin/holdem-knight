/** @vitest-environment jsdom */
import { cents, type LedgerEvent } from "@holdem-knight/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data", () => ({ repository: {}, currentOrganizerId: () => "guest" }));

const { handEvents } = await import("@/data/ledger");
const { HandsDialog } = await import("./HandsDialog");

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
afterEach(cleanup);

const GAME = "g";
const PLAYER = "p";
const HAND = 200;

function buy(id: string, type: "buy_in" | "rebuy", at: number): LedgerEvent {
  return {
    id,
    organizerId: "guest",
    gameId: GAME,
    occurredAt: at,
    type,
    playerId: PLAYER,
    chips: HAND,
  };
}

/** A player at `hands` hands: a first buy-in and a rebuy for each hand after it. */
function boughtTo(hands: number): LedgerEvent[] {
  return Array.from({ length: hands }, (_, i) =>
    buy(`e${i + 1}`, i === 0 ? "buy_in" : "rebuy", i + 1),
  );
}

function open(
  currentHands: number,
  onSubmit = vi.fn(),
  onRemove?: () => void,
  { initialHands = currentHands, saving = false } = {},
) {
  render(
    <HandsDialog
      title="调整 Buy-in · 阿杰"
      initialHands={initialHands}
      review={{ currentHands }}
      handChips={HAND}
      ratio={{ chips: 1, amount: cents(100) }}
      currency="CNY"
      saving={saving}
      saveFailed={false}
      onSubmit={onSubmit}
      onRemove={onRemove}
      onClose={() => {}}
    />,
  );
  return onSubmit;
}

const field = () => screen.getByRole<HTMLInputElement>("textbox");
const confirm = () => screen.getByRole<HTMLButtonElement>("button", { name: /^确认/ });

/** What reaches the ledger from the hands the dialog sent, without the ids and times it is given. */
function written(events: readonly LedgerEvent[], to: number) {
  return handEvents(GAME, events, { playerId: PLAYER, handChips: HAND, change: { to } }).map(
    ({ id: _id, occurredAt: _at, organizerId: _org, ...rest }) => rest,
  );
}

describe("adjusting Buy-ins in one dialog", () => {
  it("writes one rebuy of a hand for +1, on the first confirm", () => {
    const onSubmit = open(2);
    fireEvent.click(screen.getByRole("button", { name: "加 1 个 Buy-in" }));
    expect(confirm().textContent).toBe("确认 +1 手");
    fireEvent.click(confirm());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(3);
    expect(written(boughtTo(2), 3)).toEqual([
      { gameId: GAME, type: "rebuy", playerId: PLAYER, chips: HAND },
    ]);
  });

  it("takes back the latest rebuy for −1, on the first confirm", () => {
    const onSubmit = open(3);
    fireEvent.click(screen.getByRole("button", { name: "减 1 个 Buy-in" }));
    expect(confirm().textContent).toBe("确认 −1 手");
    // One minus sign for the hands, the chips and the cash
    expect(screen.getByText("−1 手 · −200 筹码")).toBeTruthy();
    expect(screen.getByText("（−¥200.00）")).toBeTruthy();
    fireEvent.click(confirm());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(2);
    expect(written(boughtTo(3), 2)).toEqual([
      { gameId: GAME, type: "reversal", reversedEventId: "e3" },
    ]);
  });

  it("writes one rebuy of several hands for a typed change", () => {
    const onSubmit = open(1);
    fireEvent.change(field(), { target: { value: "4" } });
    expect(confirm().textContent).toBe("确认 +3 手");
    fireEvent.click(confirm());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(4);
    expect(written(boughtTo(1), 4)).toEqual([
      { gameId: GAME, type: "rebuy", playerId: PLAYER, chips: 3 * HAND },
    ]);
  });

  it("shows the change and the result as the number changes", () => {
    open(2);
    fireEvent.click(screen.getByRole("button", { name: "加 1 个 Buy-in" }));
    expect(screen.getByText("+1 手 · +200 筹码")).toBeTruthy();
    expect(screen.getByText("（+¥200.00）")).toBeTruthy();
    expect(screen.getByText("3 手 · 600 筹码")).toBeTruthy();
  });

  it("names no change and cannot be confirmed with the hands as they are", () => {
    const onSubmit = open(2);
    expect(confirm().textContent).toBe("确认");
    expect(confirm().disabled).toBe(true);
    expect(screen.getByText("2 手 · 400 筹码")).toBeTruthy();
    expect(screen.getByText("按整手记，1 手 = 200 筹码")).toBeTruthy();
    fireEvent.submit(field());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each(["0", "", "abc"])("says why %j cannot be taken, instead of a silent button", (value) => {
    const onSubmit = open(2);
    fireEvent.change(field(), { target: { value } });
    expect(confirm().disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("只能按整手记，请输入大于 0 的整数");
    // The note stays laid out, unseen, so the line keeps its height
    expect(screen.getByText("按整手记，1 手 = 200 筹码").getAttribute("aria-hidden")).toBe("true");
    fireEvent.submit(field());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps 移出这局 where it is offered", () => {
    const onRemove = vi.fn();
    open(1, vi.fn(), onRemove);
    fireEvent.click(screen.getByRole("button", { name: "移出这局" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("has no step after the confirm and nothing to undo", () => {
    open(2);
    fireEvent.click(screen.getByRole("button", { name: "加 1 个 Buy-in" }));
    fireEvent.click(confirm());
    expect(screen.queryByRole("button", { name: "返回" })).toBeNull();
    expect(screen.queryByRole("button", { name: /撤销/ })).toBeNull();
  });

  it("adds the organizer's own first Buy-in in one confirm", () => {
    const onSubmit = open(0, vi.fn(), undefined, { initialHands: 1 });
    expect(confirm().textContent).toBe("确认 +1 手");
    expect(confirm().disabled).toBe(false);
    fireEvent.click(confirm());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(1);
  });

  it("submits nothing while a change is being saved", () => {
    const onSubmit = open(2, vi.fn(), undefined, { saving: true });
    fireEvent.click(screen.getByRole("button", { name: "加 1 个 Buy-in" }));
    expect(confirm().disabled).toBe(true);
    fireEvent.click(confirm());
    fireEvent.submit(field());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each(["1.5", "-1", "−1"])("cannot submit %j by the button or the form", (value) => {
    const onSubmit = open(2);
    fireEvent.change(field(), { target: { value } });
    expect(confirm().disabled).toBe(true);
    fireEvent.click(confirm());
    fireEvent.submit(field());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("只能按整手记，请输入大于 0 的整数");
  });
});
