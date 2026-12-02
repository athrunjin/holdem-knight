/** @vitest-environment jsdom */

/**
 * A game's row on 牌局's Host face, swiped aside to delete its game: the drag that opens it and
 * the one that does not, the confirmation under it, and what a failed write leaves.
 */
import { cents, type Game } from "@holdem-knight/core";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

const data = vi.hoisted(() => ({
  mutateAsync: vi.fn<(game: unknown) => Promise<void>>(),
  /** What the last step asked to run once the deletion is written */
  beforeRefresh: undefined as (() => unknown) | undefined,
}));
vi.mock("@/data/games", () => ({
  useDeleteGame: (options?: { beforeRefresh?: () => unknown }) => {
    data.beforeRefresh = options?.beforeRefresh;
    return { mutateAsync: data.mutateAsync };
  },
}));

const { SwipeToDelete } = await import("./SwipeToDelete");
const { DeleteGameFoot } = await import("./DeleteGameStep");
const { GameDeletionProvider, useGameDeletionState, withHeld } = await import("./game-deletion");

const text = t.gamePages.deleteGame;

const game = (id: string, status: Game["status"]): Game => ({
  id,
  organizerId: "o",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 100, amount: cents(100) },
  status,
  createdAt: id === "a" ? 2 : 1,
});

/** The books' games, which the list reads as it would after a write */
let books: Game[] = [];

function List() {
  const deletion = useGameDeletionState();
  return (
    <GameDeletionProvider value={deletion}>
      <section>
        <h2>
          <button type="button">heading</button>
        </h2>
        <ul>
          {withHeld(books, deletion.held).map((each) => (
            <SwipeToDelete key={each.id} game={each}>
              <div>
                <a href={`/games/${each.id}`}>row {each.id}</a>
              </div>
            </SwipeToDelete>
          ))}
        </ul>
      </section>
      <p role="status">{deletion.said}</p>
    </GameDeletionProvider>
  );
}

/** The part of a row that moves, by its link */
const layerOf = (id: string) =>
  screen.getByRole("link", { name: `row ${id}` }).parentElement?.parentElement as HTMLElement;

/** A drag on a row by dispatched pointer events, no finger */
function drag(id: string, dx: number, dy = 0) {
  const layer = layerOf(id);
  fireEvent.pointerDown(layer, { clientX: 200, clientY: 100, button: 0 });
  fireEvent.pointerMove(layer, { clientX: 200 + dx / 2, clientY: 100 + dy / 2 });
  fireEvent.pointerMove(layer, { clientX: 200 + dx, clientY: 100 + dy });
  fireEvent.pointerUp(layer, { clientX: 200 + dx, clientY: 100 + dy });
}

/** 删除 in a row's confirmation */
const confirmIn = (id: string) =>
  within(document.getElementById(`delete-${id}`) as HTMLElement).getByRole("button", {
    name: text.confirm,
  });

const deleteButton = () => screen.queryByRole("button", { name: text.deleteGame });

afterEach(cleanup);
beforeEach(() => {
  books = [game("a", "open"), game("b", "settled")];
  data.mutateAsync.mockReset();
});

describe("swiping a game's row", () => {
  it("shows no delete button while closed", () => {
    render(<List />);
    expect(deleteButton()).toBeNull();
  });

  it("stays open past half the panel, and closes short of it", () => {
    render(<List />);
    drag("a", -20);
    expect(deleteButton()).toBeNull();
    drag("a", -100);
    expect(deleteButton()).not.toBeNull();
    expect(layerOf("a").style.transform).toBe("translateX(-64px)");
  });

  it("never opens on a drag mostly along the page", () => {
    render(<List />);
    drag("a", -60, 120);
    expect(deleteButton()).toBeNull();
  });

  it("keeps one row open at a time, and closes on Escape", () => {
    render(<List />);
    drag("a", -100);
    fireEvent.pointerDown(layerOf("b"), { clientX: 200, clientY: 100, button: 0 });
    drag("b", -100);
    expect(layerOf("a").style.transform).toBe("");
    expect(layerOf("b").style.transform).toBe("translateX(-64px)");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(layerOf("b").style.transform).toBe("");
  });

  it("closes on a tap on the open row, which opens nothing", () => {
    render(<List />);
    drag("a", -100);
    const link = screen.getByRole("link", { name: "row a" });
    const opened = vi.fn();
    link.addEventListener("click", opened);
    fireEvent.pointerDown(layerOf("a"), { clientX: 200, clientY: 100, button: 0 });
    fireEvent.click(link);
    expect(opened).not.toHaveBeenCalled();
    expect(layerOf("a").style.transform).toBe("");
  });

  it("swallows the click a drag ends in", () => {
    render(<List />);
    const link = screen.getByRole("link", { name: "row a" });
    const opened = vi.fn();
    link.addEventListener("click", opened);
    drag("a", -100);
    expect(fireEvent.click(link)).toBe(false);
    expect(opened).not.toHaveBeenCalled();
  });

  it("opens the game at the first click after the red button and Back", () => {
    render(<List />);
    const link = screen.getByRole("link", { name: "row a" });
    const opened = vi.fn();
    link.addEventListener("click", opened);
    // A touch drag: no click follows it
    drag("a", -100);
    fireEvent.click(deleteButton() as HTMLElement);
    const step = document.getElementById("delete-a") as HTMLElement;
    fireEvent.click(within(step).getByRole("button", { name: t.common.back }));
    // Enter on a link is a click with no pointer
    expect(fireEvent.click(link)).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("lets only the pointer that started a drag end it", () => {
    render(<List />);
    const layer = layerOf("a");
    fireEvent.pointerDown(layer, { pointerId: 1, clientX: 200, clientY: 100, button: 0 });
    fireEvent.pointerMove(layer, { pointerId: 1, clientX: 160, clientY: 100 });
    expect(layer.style.transform).toBe("translateX(-40px)");
    // A second finger comes down, lifts and is cancelled: the first one's drag goes on
    fireEvent.pointerDown(layer, { pointerId: 2, clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerUp(layer, { pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerCancel(layer, { pointerId: 2 });
    expect(layer.style.transform).toBe("translateX(-40px)");
    // Still being dragged: the panel shows, not yet to be used
    expect(deleteButton()?.closest("[inert]")).not.toBeNull();
    fireEvent.pointerMove(layer, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(layer, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(layer.style.transform).toBe("translateX(-64px)");
    expect(deleteButton()).not.toBeNull();
  });

  it("ends a drag let go off the row before it went across", () => {
    render(<List />);
    const layer = layerOf("a");
    const link = screen.getByRole("link", { name: "row a" });
    const opened = vi.fn();
    link.addEventListener("click", opened);
    // Pressed on the row, moved off it a little and let go elsewhere
    fireEvent.pointerDown(layer, { pointerId: 1, clientX: 200, clientY: 100, button: 0 });
    fireEvent.pointerMove(layer, { pointerId: 1, clientX: 197, clientY: 103 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientX: 197, clientY: 300 });
    // A mouse passing over the row with no button down moves nothing
    fireEvent.pointerMove(layer, {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 0,
      clientX: 100,
      clientY: 100,
    });
    expect(layer.style.transform).toBe("");
    expect(deleteButton()).toBeNull();
    // The next swipe opens it, and its click is swallowed
    drag("a", -100);
    expect(deleteButton()).not.toBeNull();
    expect(fireEvent.click(link)).toBe(false);
    expect(opened).not.toHaveBeenCalled();
  });

  it("drops a mouse drag whose release nothing heard, at its next move with no button down", () => {
    render(<List />);
    const layer = layerOf("a");
    const mouse = { pointerId: 1, pointerType: "mouse" };
    fireEvent.pointerDown(layer, { ...mouse, clientX: 200, clientY: 100, button: 0, buttons: 1 });
    // Let go outside the window: no pointerup reaches the page
    fireEvent.pointerMove(layer, { ...mouse, buttons: 0, clientX: 100, clientY: 100 });
    expect(layer.style.transform).toBe("");
    fireEvent.pointerDown(layer, { ...mouse, clientX: 200, clientY: 100, button: 0, buttons: 1 });
    fireEvent.pointerMove(layer, { ...mouse, buttons: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(layer, { ...mouse, buttons: 0, clientX: 100, clientY: 100 });
    expect(deleteButton()).not.toBeNull();
  });

  it("swallows no later click once a touch drag has ended with none", async () => {
    render(<List />);
    const link = screen.getByRole("link", { name: "row a" });
    const opened = vi.fn();
    link.addEventListener("click", opened);
    drag("a", -20);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(fireEvent.click(link)).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
  });
});

describe("confirming a deletion", () => {
  it("asks in place in the words for the game's state, and does not delete on the button", async () => {
    render(<List />);
    drag("b", -100);
    fireEvent.click(deleteButton() as HTMLElement);
    expect(data.mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByText(text.settledNote)).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(t.common.back));
  });

  it("brings the opened step into view clear of the navigation, then focuses Back without scrolling", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      render(<List />);
      drag("b", -100);
      fireEvent.click(deleteButton() as HTMLElement);
      const step = document.getElementById("delete-b") as HTMLElement;
      const back = within(step).getByRole("button", { name: t.common.back });
      const focus = vi.spyOn(back, "focus");
      await waitFor(() => expect(document.activeElement).toBe(back));
      expect(scrolled).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
      const frame = scrolled.mock.contexts[0] as HTMLElement;
      expect(frame.contains(step)).toBe(true);
      expect(frame.className).toContain("scroll-mb-[calc(5rem+env(safe-area-inset-bottom))]");
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    } finally {
      // jsdom has no scrollIntoView of its own
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("keeps the row and says so in one line where the write fails", async () => {
    data.mutateAsync.mockRejectedValue(new Error("refused"));
    render(<List />);
    drag("a", -100);
    fireEvent.click(deleteButton() as HTMLElement);
    expect(screen.getByText(text.liveNote)).toBeTruthy();
    await act(async () => {
      fireEvent.click(confirmIn("a"));
    });

    expect(data.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe(text.failed);
    const row = screen.getByRole("link", { name: "row a" }).closest("li");
    expect(row?.hasAttribute("data-leaving")).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("lets the row leave once written, telling a reader, and moves focus to the next row", async () => {
    data.mutateAsync.mockImplementation(async () => {
      // The books no longer list it once written
      books = books.filter(({ id }) => id !== "a");
    });
    render(<List />);
    drag("a", -100);
    fireEvent.click(deleteButton() as HTMLElement);
    await act(async () => {
      fireEvent.click(confirmIn("a"));
    });

    const row = screen.getByRole("link", { name: "row a" }).closest("li");
    expect(row?.hasAttribute("data-leaving")).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(text.deleted);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "row b" }));
  });
});

describe("deleting from the foot of a game's page", () => {
  it("leaves the page once the deletion is written, before the books are read again", async () => {
    const order: string[] = [];
    data.mutateAsync.mockImplementation(async () => {
      order.push("written");
      await data.beforeRefresh?.();
      order.push("read again");
    });
    const onDeleted = vi.fn(() => {
      order.push("left");
    });
    render(<DeleteGameFoot game={game("b", "settled")} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: text.deleteGame }));
    await act(async () => {
      fireEvent.click(confirmIn("b"));
    });

    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["written", "left", "read again"]);
  });

  it("stays on the page with the one gold line where the write fails", async () => {
    data.mutateAsync.mockRejectedValue(new Error("refused"));
    const onDeleted = vi.fn();
    render(<DeleteGameFoot game={game("b", "settled")} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: text.deleteGame }));
    await act(async () => {
      fireEvent.click(confirmIn("b"));
    });

    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(text.failed);
  });
});
