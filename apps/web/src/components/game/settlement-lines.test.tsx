/** @vitest-environment jsdom */

/**
 * The settlement page's lines on each card, for one game that has them all: insurance taken by a
 * player and in the split, a charge let off and a rake seat in the split. The figures are expected
 * from the settled books themselves and the words from the catalog, not from the builders that
 * draw them, so that moving the builders (for a player's own copy of a game) changes nothing.
 */
import {
  cents,
  DEFAULT_RAKE_RULE,
  type Game,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  netOf,
  RAKE_PLAYER_ID,
  settleBooks,
} from "@holdem-knight/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { chargeClock, formatClock } from "@/lib/charges";
import { formatGameAmount, formatGameMoney } from "@/lib/currency";

// jsdom lays nothing out: a range measures as nothing, as an element does there
Range.prototype.getBoundingClientRect = () => new DOMRect();
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const MIN = 60_000;
const T0 = Date.UTC(2026, 10, 28, 12);

const game: Game = {
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  handChips: 1000,
  status: "settled",
  createdAt: T0,
  settledAt: T0 + 180 * MIN,
  timeZone: "Asia/Shanghai",
  timer: { elapsedMs: 180 * MIN, runs: [{ from: T0, to: T0 + 180 * MIN }] },
  insurance: {
    oddsHundredths: [3000, 1500, 1000, 800, 600, 500, 400, 350, 300, 250, 220, 200, 180, 160, 140],
    tieOuts: "include",
    refundPremium: false,
  },
  insuranceOwner: "a",
  insuranceInSplit: true,
  rake: DEFAULT_RAKE_RULE,
  rakeInSplit: true,
  tableFee: { amount: cents(5000), minMinutes: 30 },
  imbalanceHandling: "split",
  // A is let off the table fee
  waivedCharges: [{ playerId: "a", kind: "table_fee" }],
};

let n = 0;
const ev = (type: "buy_in" | "cash_out" | "rake", playerId: string, chips: number, min: number) =>
  ({
    id: `e${++n}`,
    organizerId: "me",
    gameId: "g",
    occurredAt: T0 + min * MIN,
    type,
    playerId,
    chips,
  }) as LedgerEvent;

/** A and C win, B loses; the insurance seat wins, and the rake is taken: 300 chips too many. */
const events: LedgerEvent[] = [
  ev("buy_in", "a", 1000, 0),
  ev("buy_in", "b", 1000, 0),
  ev("buy_in", "c", 1000, 0),
  ev("buy_in", INSURANCE_PLAYER_ID, 1000, 0),
  ev("rake", RAKE_PLAYER_ID, 100, 60),
  ev("cash_out", "a", 1600, 170),
  ev("cash_out", "b", 400, 171),
  ev("cash_out", "c", 1100, 172),
  ev("cash_out", INSURANCE_PLAYER_ID, 1100, 173),
];

const players = [
  { id: "a", organizerId: "me", name: "阿安", initials: "aa", createdAt: 1 },
  { id: "b", organizerId: "me", name: "小白", initials: "xb", createdAt: 1 },
  { id: "c", organizerId: "me", name: "陈晨", initials: "cc", createdAt: 1 },
];

vi.mock("@tanstack/react-router", async (original) => ({
  // The page's component is split off, and loaded as the router loads it
  ...(await original<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (options: { component: () => ReactNode }) => ({
    options,
    useParams: () => ({ gameId: "g" }),
    useSearch: () => ({}),
    useNavigate: () => () => undefined,
  }),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/data", () => ({ organizerNameOf: () => "老王" }));
/** The game and ledger the page is given, which a test may swap. */
let shown = { game, events };

vi.mock("@/data/games", () => ({
  useGame: () => ({ data: shown.game }),
  useSaveGame: () => ({ isPending: false, isError: false, mutate: () => undefined }),
  useDeleteGame: () => ({ mutateAsync: async () => undefined }),
}));
vi.mock("@/data/ledger", () => ({ useLedger: () => ({ data: shown.events }) }));
vi.mock("@/data/players", () => ({ usePlayers: () => ({ data: players }) }));
vi.mock("@/data/summaries", () => ({
  useSaveSettlement: () => ({ isPending: false, isError: false, mutate: () => undefined }),
}));

const { Route } = await import("@/routes/games/$gameId/settlement");
const Page = (Route as unknown as { options: { component: () => ReactNode } }).options.component;

afterEach(() => {
  cleanup();
  shown = { game, events };
});

/** The page drawn with every card open. */
async function openPage() {
  // Loaded first, as the router does before it draws the page
  await (Page as { preload?: () => Promise<void> }).preload?.();
  await act(async () => {
    render(
      <Suspense>
        <Page />
      </Suspense>,
    );
  });
  fireEvent.click(await screen.findByRole("switch", { name: t.game.resultCards.details }));
}

/** Each line under a card's row, as drawn: its words, its figure and its box, if it has one. */
function linesOf(name: string) {
  const card = screen.getByRole("region", { name });
  return [...card.querySelectorAll<HTMLElement>(":scope > div > div > .min-h-6")].map((line) => {
    const box = line.querySelector("input");
    const parts = [...line.children].map((part) => (part as HTMLElement).textContent ?? "");
    return {
      label: (parts[0] ?? line.textContent ?? "").trim(),
      amount: (parts[1] ?? "").trim(),
      ...(box && { on: box.checked }),
    };
  });
}

const money = (value: number) =>
  formatGameAmount(cents(value), "CNY", value === 0 ? "auto" : "exceptZero");

describe("the settlement page's lines", () => {
  const books = settleBooks(game, events, chargeClock(game));
  const shareOf = (id: string) => netOf(books.outcome.nets, id) - netOf(books.chipNets, id);

  it("are the charges, the split and the insurance, as the settled books have them", async () => {
    await openPage();

    expect(books.outcome.difference).not.toBe(0);
    const seated = (id: string) => books.statuses.find((s) => s.playerId === id)?.seatedMs ?? 0;
    const fee = t.game.chargeLines.timeChargePlayer(formatGameMoney(cents(5000), "CNY"));

    expect(linesOf("阿安")).toEqual([
      { label: t.game.chargeLines.atTheTable(formatClock(seated("a")), ""), amount: "" },
      // Let off: struck through, its box off, its figure kept
      { label: fee, amount: money(-5000), on: false },
      { label: t.gamePages.settlement.splitTheDifference, amount: money(shareOf("a")) },
      { label: t.common.insurance, amount: money(netOf(books.chipNets, INSURANCE_PLAYER_ID)) },
      {
        label: t.gamePages.settlement.splitTheDifferenceInsurance,
        amount: money(shareOf(INSURANCE_PLAYER_ID)),
        on: true,
      },
    ]);
    // B lost, so takes no share of a difference too many chips came to
    expect(shareOf("b")).toBe(0);
    expect(linesOf("小白")).toEqual([
      { label: t.game.chargeLines.atTheTable(formatClock(seated("b")), ""), amount: "" },
      { label: fee, amount: money(-5000), on: true },
    ]);
    expect(linesOf("陈晨")).toEqual([
      { label: t.game.chargeLines.atTheTable(formatClock(seated("c")), ""), amount: "" },
      { label: fee, amount: money(-5000), on: true },
      { label: t.gamePages.settlement.splitTheDifference, amount: money(shareOf("c")) },
    ]);
    // The rake seat's share of the split, with its switch, ends the organizer's lines
    expect(linesOf("老王").at(-1)).toEqual({
      label: t.gamePages.settlement.splitTheDifferenceRake,
      amount: money(shareOf(RAKE_PLAYER_ID)),
      on: true,
    });
  });

  /** The box of a line of the host's card, with the line's figure. */
  const seatLine = (label: string) => {
    const line = linesOf("老王").find((l) => l.label === label);
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(label) });
    return { amount: line?.amount, on: line?.on, disabled: box.disabled };
  };
  const { insurance: _, insuranceOwner: __, insuranceInSplit: ___, ...uninsured } = game;
  const { rakeInSplit: ____, tableFee: _____, waivedCharges: ______, ...raked } = uninsured;
  const settling: Game = { ...raked, status: "settling" };

  it("have a seat left out take what the players cannot, its switch locked", async () => {
    shown = {
      game: settling,
      events: [
        ev("buy_in", "a", 1000, 0),
        ev("buy_in", "b", 1000, 0),
        ev("rake", RAKE_PLAYER_ID, 1000, 60),
        ev("cash_out", "a", 1100, 170),
        ev("cash_out", "b", 800, 171),
      ],
    };
    await openPage();
    expect(seatLine(t.gamePages.settlement.splitTheDifferenceRake)).toEqual({
      amount: money(-80_000),
      on: true,
      disabled: true,
    });
  });

  it("stay on the host's card where the split leaves the host with nothing", async () => {
    // No one lost, so the whole of what was won goes
    shown = {
      game: settling,
      events: [
        ev("buy_in", "a", 1000, 0),
        ev("rake", RAKE_PLAYER_ID, 1000, 60),
        ev("cash_out", "a", 1100, 170),
      ],
    };
    await openPage();
    expect(seatLine(t.gamePages.settlement.splitTheDifferenceRake)).toEqual({
      amount: money(-100_000),
      on: true,
      disabled: true,
    });
    cleanup();

    // The rake, switched on, is at 0 before the insurance A takes gives up the rest
    shown = {
      game: { ...settling, rakeInSplit: true, insuranceOwner: "a" },
      events: [
        ev("buy_in", "a", 1000, 0),
        ev("buy_in", "b", 1000, 0),
        ev("buy_in", INSURANCE_PLAYER_ID, 1000, 0),
        ev("rake", RAKE_PLAYER_ID, 300, 60),
        ev("cash_out", "a", 1100, 170),
        ev("cash_out", "b", 800, 171),
        ev("cash_out", INSURANCE_PLAYER_ID, 2000, 172),
      ],
    };
    await openPage();
    // Still there to be switched off
    expect(seatLine(t.gamePages.settlement.splitTheDifferenceRake)).toEqual({
      amount: money(-30_000),
      on: true,
      disabled: false,
    });
  });
});
