/** @vitest-environment jsdom */

/**
 * A played game's row: its parts open under it with their signs, a gain with its plus and a loss
 * with its minus, where the Host row's parts are written as they always were.
 */
import { cents, type Game, type GameSummary } from "@holdem-knight/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { formatGameMoney } from "@/lib/currency";
import type { PlayedRow } from "@/lib/played-games";
import { OPTION_MARKS } from "./GameOptions";

// The row's links need no router to be drawn
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="/" className={className}>
      {children}
    </a>
  ),
}));

const summaries: GameSummary[] = [];
vi.mock("@/data/summaries", () => ({ useGameSummaries: () => ({ data: summaries }) }));

const { GameListRow } = await import("./GameListRow");

afterEach(cleanup);

const played: PlayedRow = {
  day: "2026-11-24",
  startedAt: Date.UTC(2026, 10, 24, 9),
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  options: ["wage"],
  total: cents(157000),
  parts: [
    { key: "play", amount: cents(160000) },
    { key: "wage", amount: cents(-3000) },
  ],
  open: { pay: false, receive: true },
  opens: { own: false, spaceId: "s", gameId: "g" },
};

/** An animation's end, by whichever name the page listens for it under */
const animationEnd = (element: HTMLElement) => {
  for (const name of ["animationend", "webkitAnimationEnd"]) {
    act(() => {
      element.dispatchEvent(new Event(name, { bubbles: true }));
    });
  }
};

const partsOf = () =>
  [...document.querySelectorAll("li li")].map((part) => (part as HTMLElement).textContent);

describe("a played game's row", () => {
  it("writes each part with its sign, and a loss in the loss color", () => {
    render(<GameListRow played={played} />);
    fireEvent.click(screen.getByRole("button", { name: t.gamePages.list.showParts }));
    expect(partsOf()).toEqual([
      `${t.gamePages.list.fromPlay}${formatGameMoney(cents(160000), "CNY", "exceptZero")}`,
      `${OPTION_MARKS.wage.label}${formatGameMoney(cents(-3000), "CNY", "exceptZero")}`,
    ]);
    expect(partsOf()[0]).toContain("+¥1,600");
    expect(screen.getByText(formatGameMoney(cents(-3000), "CNY")).className).toContain("text-loss");
    expect(screen.getByText("+¥1,600").className).not.toContain("text-loss");
  });

  it("opens its parts by their grid row, and closes them away", () => {
    render(<GameListRow played={played} />);
    const button = screen.getByRole("button", { name: t.gamePages.list.showParts });
    fireEvent.click(button);
    const fold = document.querySelector("li > div.grid") as HTMLElement;
    expect(fold.className).toContain("animate-unfold-rows");
    fireEvent.click(button);
    expect(fold.className).toContain("animate-fold-rows");
    // Its parts are gone once the fold itself ends, not when what is inside it ends
    animationEnd(fold.querySelector("ul") as HTMLElement);
    expect(partsOf()).toHaveLength(2);
    animationEnd(fold);
    expect(partsOf()).toEqual([]);
  });
});

describe("the Host's row", () => {
  it("writes its parts without a sign, as before", () => {
    const game: Game = {
      id: "h",
      organizerId: "me",
      currency: "CNY",
      smallBlindChips: 5,
      bigBlindChips: 10,
      chipRatio: { chips: 1, amount: cents(100) },
      buyInBigBlinds: 100,
      handChips: 1000,
      status: "settled",
      createdAt: Date.UTC(2026, 10, 24, 9),
      settledAt: Date.UTC(2026, 10, 24, 12),
      wage: { hourly: cents(1000) },
    };
    summaries.splice(0, summaries.length, {
      id: "h",
      organizerId: "me",
      basis: "b",
      startedAt: game.createdAt,
      day: "2026-11-24",
      settledAt: game.settledAt as number,
      currency: "CNY",
      chipRatio: game.chipRatio,
      smallBlindChips: 5,
      bigBlindChips: 10,
      playerCount: 2,
      income: { rake: cents(0), insurance: cents(0), wage: cents(6000), tableFee: cents(0) },
      difference: cents(0),
      absorbed: cents(0),
      players: [],
      transfers: [],
    });
    render(<GameListRow game={game} />);
    fireEvent.click(screen.getByRole("button", { name: t.gamePages.list.showRevenue }));
    expect(partsOf()).toEqual([`${OPTION_MARKS.wage.label}${formatGameMoney(cents(6000), "CNY")}`]);
    expect(document.querySelector("li > div.grid")).toBeNull();
    expect(document.querySelector(".animate-unfold")).not.toBeNull();
  });
});
