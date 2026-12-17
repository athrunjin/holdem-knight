/** @vitest-environment jsdom */

/**
 * A game's row: its options in a small block, and its parts opening in one line under it, the
 * same way on both faces, a played game's with their signs and the Host's without.
 */
import {
  cents,
  DEFAULT_RAKE_RULE,
  type Game,
  type GameSummary,
  ORGANIZER_PLAYER_ID,
  RULE_30,
} from "@holdem-knight/core";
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
const reading = { pending: false };
vi.mock("@/data/summaries", () => ({
  useGameSummaries: () => ({
    data: reading.pending ? undefined : summaries,
    isPending: reading.pending,
  }),
}));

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

/** The parts shown, leaving out the measures hidden beside them */
const partsOf = () =>
  [...document.querySelectorAll("li li")]
    .filter((part) => !part.closest("[aria-hidden]"))
    .map((part) => (part as HTMLElement).textContent);

describe("the button of a row's figure", () => {
  it("is named with the whole amount, opened and closed", () => {
    render(<GameListRow played={played} />);
    const { showParts, hideParts } = t.gamePages.list;
    const amount = formatGameMoney(cents(157000), "CNY", "exceptZero");
    expect(amount).toContain("1,570");
    fireEvent.click(screen.getByRole("button", { name: `${showParts}${t.common.colon}${amount}` }));
    expect(
      screen.getByRole("button", { name: `${hideParts}${t.common.colon}${amount}` }),
    ).toBeTruthy();
  });
});

describe("a played game's row", () => {
  it("writes each part with its sign, and a loss in the loss color", () => {
    render(<GameListRow played={played} />);
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(`^${t.gamePages.list.showParts}`) }),
    );
    expect(partsOf()).toEqual([
      `${t.gamePages.list.chips}${formatGameMoney(cents(160000), "CNY", "exceptZero")}`,
      `${OPTION_MARKS.wage.label}${formatGameMoney(cents(-3000), "CNY", "exceptZero")}`,
    ]);
    expect(partsOf()[0]).toContain("+¥1,600");
    // Leaving out the measures hidden beside the parts
    const shown = { ignore: "[aria-hidden] *, script, style" };
    expect(screen.getByText(formatGameMoney(cents(-3000), "CNY"), shown).className).toContain(
      "text-loss",
    );
    expect(screen.getByText("+¥1,600", shown).className).not.toContain("text-loss");
  });

  it("opens its parts by their grid row and closes them away, every time", () => {
    render(<GameListRow played={played} />);
    const button = screen.getByRole("button", {
      name: new RegExp(`^${t.gamePages.list.showParts}`),
    });
    for (const _ of [1, 2]) {
      fireEvent.click(button);
      const fold = document.querySelector("li > div.grid") as HTMLElement;
      expect(fold.className).toContain("animate-unfold-rows");
      expect(fold.querySelector("ul:not([aria-hidden] ul)")?.className).toContain(
        "animate-unroll-left",
      );
      fireEvent.click(button);
      expect(fold.className).toContain("animate-fold-rows");
      // Its parts are gone once the fold itself ends, not when what is inside it ends
      animationEnd(fold.querySelector("ul") as HTMLElement);
      expect(partsOf()).toHaveLength(2);
      animationEnd(fold);
      expect(partsOf()).toEqual([]);
      expect(document.querySelector("li > div.grid")).toBeNull();
    }
  });

  it("names its options in one line, and four on one line too where the figure fits beside them", () => {
    const block = () =>
      screen.getByText(OPTION_MARKS.wage.label, { ignore: "[aria-hidden] *, script, style" })
        .parentElement as HTMLElement;
    render(<GameListRow played={{ ...played, options: ["insurance", "wage", "tableFee"] }} />);
    expect(block().className).toContain("grid-flow-col");
    expect(block().className).toContain("text-[11px]");
    cleanup();
    render(<GameListRow game={{ ...hostGame, rake: DEFAULT_RAKE_RULE, tableFee: fee }} />);
    expect(block().className).toContain("grid-flow-col");
    expect([...block().children].map((word) => word.textContent)).toEqual([
      OPTION_MARKS.wage.label,
      OPTION_MARKS.tableFee.label,
      OPTION_MARKS.rake.label,
    ]);
    cleanup();
    render(
      <GameListRow
        game={{ ...hostGame, insurance: RULE_30, rake: DEFAULT_RAKE_RULE, tableFee: fee }}
      />,
    );
    expect(block().className).toContain("grid-flow-col");
    expect([...block().children].map((word) => word.textContent)).toEqual([
      OPTION_MARKS.insurance.label,
      OPTION_MARKS.wage.label,
      OPTION_MARKS.tableFee.label,
      OPTION_MARKS.rake.label,
    ]);
  });
});

describe("a row with four option words", () => {
  const four = { ...hostGame, insurance: RULE_30, rake: DEFAULT_RAKE_RULE, tableFee: fee };
  /** Lays the row out as a narrow phone would: the figure's room, the block's two forms and the figure */
  const laidOut = (room: number) =>
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const width = this.className.includes("grid-cols-[auto_auto]")
        ? 50
        : this.className.includes("grid-flow-col")
          ? 100
          : this.className.includes("flex-1 justify-end")
            ? room
            : this.className.includes("tabular-nums") && this.closest("[aria-hidden]")
              ? 80
              : 0;
      return { width, right: 0 } as DOMRect;
    });
  const block = () =>
    screen.getByText(OPTION_MARKS.wage.label, { ignore: "[aria-hidden] *, script, style" })
      .parentElement as HTMLElement;
  const shownFigure = () =>
    screen.getByText(formatGameMoney(cents(6000), "CNY", "exceptZero"), {
      ignore: "[aria-hidden] *, script, style",
    });

  afterEach(() => vi.restoreAllMocks());

  it("keeps them on a line, before it is first drawn, where the whole figure fits there", () => {
    summaries.splice(0, summaries.length, hostSummary([]));
    laidOut(120);
    render(<GameListRow game={four} />);
    expect(block().className).toContain("grid-flow-col");
    expect(shownFigure().style.fontSize).toBe("15px");
  });

  it("puts them two by two, the figure at 15px, where it would not be whole on a line", () => {
    summaries.splice(0, summaries.length, hostSummary([]));
    // On a line it would have 40px, two by two 90px
    laidOut(40);
    render(<GameListRow game={four} />);
    expect(block().className).toContain("grid-cols-[auto_auto]");
    expect(shownFigure().style.fontSize).toBe("15px");
  });
});

const hostGame: Game = {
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
const fee = { amount: cents(5000), minMinutes: 0 };

const hostSummary = (players: GameSummary["players"]): GameSummary => ({
  id: "h",
  organizerId: "me",
  basis: "b",
  startedAt: hostGame.createdAt,
  day: "2026-11-24",
  settledAt: hostGame.settledAt as number,
  currency: "CNY",
  chipRatio: hostGame.chipRatio,
  smallBlindChips: 5,
  bigBlindChips: 10,
  playerCount: 2,
  income: { rake: cents(0), insurance: cents(0), wage: cents(6000), tableFee: cents(0) },
  difference: cents(0),
  absorbed: cents(0),
  players,
  transfers: [],
});

describe("the Host's row", () => {
  it("writes its parts without a sign, and opens them as a played row does", () => {
    summaries.splice(0, summaries.length, hostSummary([]));
    render(<GameListRow game={hostGame} />);
    const button = screen.getByRole("button", {
      name: new RegExp(`^${t.gamePages.list.showRevenue}`),
    });
    for (const _ of [1, 2]) {
      fireEvent.click(button);
      expect(partsOf()).toEqual([
        `${OPTION_MARKS.wage.label}${formatGameMoney(cents(6000), "CNY")}`,
      ]);
      const fold = document.querySelector("li > div.grid") as HTMLElement;
      expect(fold.className).toContain("animate-unfold-rows");
      fireEvent.click(button);
      expect(fold.className).toContain("animate-fold-rows");
      animationEnd(fold);
      expect(partsOf()).toEqual([]);
    }
  });

  it("names the Host's own play 筹码, as a played row names a player's", () => {
    summaries.splice(0, summaries.length, {
      ...hostSummary([
        {
          playerId: ORGANIZER_PLAYER_ID,
          boughtChips: 1000,
          cashedOutChips: 1035,
          chipNet: cents(3500),
          share: cents(0),
          insurance: cents(0),
          wage: cents(0),
          tableFee: cents(0),
          total: cents(3500),
        },
      ]),
      income: { rake: cents(0), insurance: cents(0), wage: cents(0), tableFee: cents(0) },
    });
    render(<GameListRow game={hostGame} />);
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(`^${t.gamePages.list.showRevenue}`) }),
    );
    expect(partsOf()).toEqual([`${t.gamePages.list.chips}${formatGameMoney(cents(3500), "CNY")}`]);
  });
});

describe("a settled game's row while its figure is read", () => {
  afterEach(() => {
    reading.pending = false;
  });

  it("holds its place unseen, and shows once the figure is in", () => {
    reading.pending = true;
    const { container, rerender } = render(<GameListRow game={hostGame} />);
    expect(container.querySelector("li")?.className).toContain("invisible");
    reading.pending = false;
    summaries.splice(0, summaries.length, hostSummary([]));
    rerender(<GameListRow game={hostGame} />);
    expect(container.querySelector("li")?.className).not.toContain("invisible");
  });

  it("is seen at once for a game still at the table", () => {
    reading.pending = true;
    const { container } = render(<GameListRow game={{ ...hostGame, status: "open" }} />);
    expect(container.querySelector("li")?.className).not.toContain("invisible");
  });
});
