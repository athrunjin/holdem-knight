import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { buy, leave, MIN } from "../charges/test-events";
import {
  DEFAULT_RAKE_RULE,
  type Game,
  type ImbalanceHandling,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  ORGANIZER_PLAYER_ID,
  type PlayerGameView,
  RAKE_PLAYER_ID,
  type Transfer,
} from "../domain";
import { RULE_30 } from "../insurance";
import { cents } from "../money";
import { markBadDebts, markTransfers } from "../settlement";
import { areViewsCurrent, playerGameView, playerGameViews } from "./player-view";
import { gameSummary } from "./summary";

const SETTLED_AT = 600 * MIN;
const clock = { now: SETTLED_AT, minuteOfDay: () => 0 };
const context = { clock, day: "2026-11-21" };

/** 1 chip is 1 yuan, with the clock running from the start to the settlement. */
const game = (options: Partial<Game> = {}): Game => ({
  id: "g",
  organizerId: "me",
  currency: "CNY",
  smallBlindChips: 5,
  bigBlindChips: 10,
  chipRatio: { chips: 1, amount: cents(100) },
  buyInBigBlinds: 100,
  handChips: 1000,
  status: "settled",
  createdAt: 0,
  settledAt: SETTLED_AT,
  timer: { elapsedMs: SETTLED_AT, runs: [{ from: 0, to: SETTLED_AT }] },
  timeZone: "Asia/Shanghai",
  ...options,
});

const names = new Map([
  ["a", "阿安"],
  ["b", "小白"],
  ["c", "陈晨"],
  [ORGANIZER_PLAYER_ID, "老王"],
]);

const rake = (chips: number): LedgerEvent => ({
  id: `rake-${chips}`,
  organizerId: "me",
  gameId: "g",
  occurredAt: 30 * MIN,
  type: "rake",
  playerId: RAKE_PLAYER_ID,
  chips,
});

/** A wins 500, B loses 200 and C loses 300. */
const played = () => [
  buy("a", 0, 1000),
  buy("b", 0, 1000),
  buy("c", 0, 1000),
  leave("b", 60, 800),
  leave("c", 90, 700),
  leave("a", 120, 1500),
];

const viewOf = (settled: Game, events: readonly LedgerEvent[], playerId: string) => {
  const summary = gameSummary(settled, events, context);
  const view = playerGameView(settled, summary, playerId, names);
  if (!view) throw new Error(`No view for ${playerId}`);
  return { summary, view };
};

describe("playerGameView", () => {
  it("cuts a plain game's copy from its summary, with the fewest transfers", () => {
    const settled = game();
    const { summary, view } = viewOf(settled, played(), "b");
    expect(view).toEqual({
      gameId: "g",
      organizerId: "me",
      playerId: "b",
      basis: summary.basis,
      name: "小白",
      startedAt: 0,
      day: "2026-11-21",
      settledAt: SETTLED_AT,
      playedMs: SETTLED_AT,
      timeZone: "Asia/Shanghai",
      currency: "CNY",
      chipRatio: { chips: 1, amount: 100 },
      smallBlindChips: 5,
      bigBlindChips: 10,
      buyInBigBlinds: 100,
      handChips: 1000,
      playerCount: 3,
      terms: {},
      difference: 0,
      result: summary.players.find((p) => p.playerId === "b"),
      plan: "fewest",
      transfers: [
        { direction: "pay", amount: 20000, with: "player", withName: "阿安", done: false },
      ],
    });
    // The winner receives from both, by name
    const winner = viewOf(settled, played(), "a").view;
    expect(winner.transfers.map((t) => [t.direction, t.withName, t.amount])).toEqual([
      ["receive", "陈晨", 30000],
      ["receive", "小白", 20000],
    ]);
  });

  it("keeps their share of a split difference in their row, with how it was handled", () => {
    // 100 more chips were cashed out than bought, split by win or loss
    const events = [
      buy("a", 0, 1000),
      buy("b", 0, 1000),
      leave("a", 60, 1300),
      leave("b", 60, 800),
    ];
    const { summary, view } = viewOf(game({ imbalanceHandling: "split" }), events, "a");
    expect(view.difference).toBe(10000);
    expect(view.imbalanceHandling).toBe("split");
    expect(view.result).toEqual(summary.players.find((p) => p.playerId === "a"));
    expect(view.result.share).toBe(-10000);
    expect(view).not.toHaveProperty("absorbed");
  });

  it("says the organizer covered a difference, and nothing of what it cost them", () => {
    const events = [
      buy(ORGANIZER_PLAYER_ID, 0, 1000),
      buy("a", 0, 1000),
      leave("a", 60, 1300),
      leave(ORGANIZER_PLAYER_ID, 60, 800),
    ];
    const { view } = viewOf(game({ imbalanceHandling: "organizer" }), events, "a");
    expect(view).toMatchObject({ difference: 10000, imbalanceHandling: "organizer" });
    expect(view.result.share).toBe(0);
    expect(view).not.toHaveProperty("absorbed");
    // The host is on the other side, by the name of their own record
    expect(view.transfers).toEqual([
      { direction: "receive", amount: 30000, with: "organizer", withName: "老王", done: false },
    ]);
  });

  it("states the charges' terms and the ones they were let off, and only their own", () => {
    const wage = { hourly: cents(6000) };
    const tableFee = { amount: cents(5000), minMinutes: 90 };
    const settled = game({
      wage,
      tableFee,
      rake: DEFAULT_RAKE_RULE,
      waivedCharges: [
        { playerId: "b", kind: "wage", part: "base" },
        { playerId: "a", kind: "table_fee" },
      ],
    });
    const events = [...played(), rake(100)];
    const { summary, view } = viewOf(settled, events, "b");
    expect(view.terms).toEqual({ wage, tableFee, rake: DEFAULT_RAKE_RULE });
    expect(view.waived).toEqual([{ kind: "wage", part: "base" }]);
    expect(view.result).toEqual(summary.players.find((p) => p.playerId === "b"));
    expect(view.result.wage).toBe(0);
    // A game with charges goes through the organizer
    expect(view.plan).toBe("organizer");
    expect(view.transfers.every((t) => t.with === "organizer")).toBe(true);
    expect(JSON.stringify(view)).not.toMatch(/income|"playerId":"a"/);
  });

  it("gives the player who owns the insurance its result in their row, and the terms to all", () => {
    const events = [
      ...played(),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      leave(INSURANCE_PLAYER_ID, 130, 1200),
    ];
    const insurance = { ...RULE_30, oddsTableId: "host-table" };
    const settled = game({ insurance, insuranceOwner: "c", insuranceInSplit: true });
    const owner = viewOf(settled, events, "c").view;
    expect(owner.result.insurance).toBe(20000);
    const { oddsTableId: _, ...terms } = insurance;
    expect(owner.terms).toEqual({ insurance: terms, insuranceInSplit: true });
    expect(JSON.stringify(owner)).not.toContain("host-table");
    const other = viewOf(settled, events, "b").view;
    expect(other.result.insurance).toBe(0);
    expect(other).not.toHaveProperty("insuranceOwnerId");
  });

  it("names the insurance seat as the other side only by its role, where it stays apart", () => {
    const events = [buy("a", 0, 1000), buy(INSURANCE_PLAYER_ID, 0, 1000), leave("a", 60, 1200)];
    const settled = game({
      insurance: RULE_30,
      insuranceOwner: INSURANCE_PLAYER_ID,
      collectorId: "optimal",
    });
    const { view } = viewOf(settled, events, "a");
    expect(view.transfers).toEqual([
      { direction: "receive", amount: 20000, with: "insurance", done: false },
    ]);
  });

  it("goes through a player who collects, by name, and tells the collector so", () => {
    const settled = game({ collectorId: "c" });
    const payer = viewOf(settled, played(), "b").view;
    expect(payer.plan).toBe("player");
    expect(payer).not.toHaveProperty("collecting");
    expect(payer.transfers).toEqual([
      { direction: "pay", amount: 20000, with: "collector", withName: "陈晨", done: false },
    ]);
    const collector = viewOf(settled, played(), "c").view;
    expect(collector.collecting).toBe(true);
    expect(collector.transfers.map((t) => [t.direction, t.with, t.withName])).toEqual([
      ["receive", "player", "小白"],
      ["pay", "player", "阿安"],
    ]);
  });

  it("gives a player who collects every party's whole result as a transfer, the seats' among them", () => {
    // A +200, B -200, C -300, the insurance seat +200 apart, and 100 of rake: in balance
    const events = [
      buy("a", 0, 1000),
      buy("b", 0, 1000),
      buy("c", 0, 1000),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      rake(100),
      leave("b", 60, 800),
      leave("c", 90, 700),
      leave("a", 120, 1200),
      leave(INSURANCE_PLAYER_ID, 130, 1200),
    ];
    const tableFee = { amount: cents(5000), minMinutes: 0 };
    const settled = game({
      collectorId: "c",
      tableFee,
      rake: DEFAULT_RAKE_RULE,
      insurance: RULE_30,
      insuranceOwner: INSURANCE_PLAYER_ID,
    });
    const { summary, view } = viewOf(settled, events, "c");
    // Pinned on purpose (ADR 0055): what the collector reads here is a decision, not an accident
    expect(view).toMatchObject({
      plan: "player",
      collecting: true,
      difference: 0,
      playerCount: 3,
      terms: { tableFee, rake: DEFAULT_RAKE_RULE, insurance: RULE_30 },
      result: { playerId: "c", chipNet: -30000, tableFee: 5000, total: -35000 },
    });
    expect(view.transfers).toEqual([
      { direction: "receive", amount: 25000, with: "player", withName: "小白", done: false },
      { direction: "pay", amount: 15000, with: "player", withName: "阿安", done: false },
      // The insurance seat's result, and the host's: the rake and the table fees
      { direction: "pay", amount: 20000, with: "insurance", done: false },
      { direction: "pay", amount: 25000, with: "organizer", withName: "老王", done: false },
    ]);
    expect(summary.income.rake + summary.income.tableFee).toBe(25000);
    const written = JSON.stringify(view);
    expect(written).not.toMatch(/income|absorbed|insuranceOwnerId|"a"|"b"/);
  });

  it("keeps a transfer made or set down as a bad debt, with when", () => {
    const base = game({ tableFee: { amount: cents(100), minMinutes: 0 } });
    const summary = gameSummary(base, played(), context);
    const fromB = summary.transfers.filter(({ from }) => from === "b");
    const fromC = summary.transfers.filter(({ from }) => from === "c");
    const marked = markBadDebts(markTransfers(base, fromB, true, 7), fromC, true, 9);
    const b = viewOf(marked, played(), "b").view;
    expect(b.transfers).toEqual([expect.objectContaining({ done: true, doneAt: 7 })]);
    const c = viewOf(marked, played(), "c").view;
    expect(c.transfers).toEqual([expect.objectContaining({ done: false, bad: true, badAt: 9 })]);
  });

  it("leaves out a name the books do not have", () => {
    const summary = gameSummary(game(), played(), context);
    const view = playerGameView(game(), summary, "b", new Map());
    expect(view).not.toHaveProperty("name");
    expect(view?.transfers[0]).not.toHaveProperty("withName");
  });

  it("makes no copy for the host's own record or for someone not in the game", () => {
    const events = [buy(ORGANIZER_PLAYER_ID, 0, 1000), ...played()];
    const summary = gameSummary(game(), events, context);
    expect(playerGameView(game(), summary, ORGANIZER_PLAYER_ID, names)).toBeUndefined();
    expect(playerGameView(game(), summary, "nobody", names)).toBeUndefined();
    expect(playerGameViews(game(), summary, names).map((v) => v.playerId)).toEqual(["a", "b", "c"]);
  });

  it("refuses a summary of another game", () => {
    const summary = gameSummary(game(), played(), context);
    expect(() => playerGameView(game({ id: "h" }), summary, "a", names)).toThrow(/not of the game/);
  });

  it("holds nothing of anyone else once it is written down", () => {
    const events = [
      buy(ORGANIZER_PLAYER_ID, 0, 1000),
      ...played(),
      rake(100),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      leave(INSURANCE_PLAYER_ID, 130, 900),
      leave(ORGANIZER_PLAYER_ID, 130, 1100),
    ];
    const settled = game({ rake: DEFAULT_RAKE_RULE, insurance: RULE_30, collectorId: "a" });
    const summary = gameSummary(settled, events, context);
    for (const view of playerGameViews(settled, summary, names)) {
      const written = JSON.stringify(view);
      for (const other of ["a", "b", "c"].filter((id) => id !== view.playerId)) {
        expect(written).not.toContain(`"${other}"`);
      }
      expect(written).not.toMatch(/income|absorbed|insuranceOwnerId|collectorId/);
      // The host's own row is no one's to read
      expect(written).not.toContain(`"playerId":"${ORGANIZER_PLAYER_ID}"`);
    }
  });
});

describe("areViewsCurrent", () => {
  const summary = gameSummary(game(), [buy(ORGANIZER_PLAYER_ID, 0, 100), ...played()], context);
  const views = playerGameViews(game(), summary, names);

  it("holds for one copy a player, cut from a summary with the same basis", () => {
    expect(areViewsCurrent(summary, views)).toBe(true);
    expect(areViewsCurrent(summary, views.toReversed())).toBe(true);
  });

  it("ends with a copy missing, one too many, or one cut from another basis", () => {
    expect(areViewsCurrent(summary, views.slice(1))).toBe(false);
    expect(areViewsCurrent(summary, [...views, { playerId: "d", basis: summary.basis }])).toBe(
      false,
    );
    expect(areViewsCurrent(summary, [...views.slice(1), views[1] as PlayerGameView])).toBe(false);
    expect(
      areViewsCurrent(
        summary,
        views.map((v) => ({ ...v, basis: "old" })),
      ),
    ).toBe(false);
  });

  it("expects copies only of the players asked for", () => {
    const some = views.filter((v) => v.playerId !== "c");
    expect(areViewsCurrent(summary, some, (id) => id !== "c")).toBe(true);
    expect(areViewsCurrent(summary, views, (id) => id !== "c")).toBe(false);
  });

  it("holds for a game with no one but the host, which has no copies", () => {
    const alone = gameSummary(
      game(),
      [buy(ORGANIZER_PLAYER_ID, 0, 100), leave(ORGANIZER_PLAYER_ID, 10, 100)],
      context,
    );
    expect(areViewsCurrent(alone, [])).toBe(true);
  });
});

describe("the copies of a game", () => {
  const handlings: (ImbalanceHandling | undefined)[] = [undefined, "split", "organizer", "ignore"];
  const books = fc.record({
    players: fc.array(
      fc.record({
        bought: fc.integer({ min: 1, max: 50_000 }),
        left: fc.integer({ min: 0, max: 80_000 }),
      }),
      { minLength: 1, maxLength: 8 },
    ),
    hostPlays: fc.boolean(),
    insuranceLeft: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: undefined }),
    rakeChips: fc.integer({ min: 0, max: 3000 }),
    handling: fc.constantFrom(...handlings),
    owner: fc.constantFrom(undefined, "p0", INSURANCE_PLAYER_ID, ORGANIZER_PLAYER_ID),
    collector: fc.constantFrom(undefined, "optimal", "p1", ORGANIZER_PLAYER_ID),
    charged: fc.boolean(),
    waiveFirst: fc.boolean(),
    markFirst: fc.boolean(),
    ratio: fc.record({
      chips: fc.integer({ min: 1, max: 300 }),
      amount: fc.integer({ min: 1, max: 50_000 }).map(cents),
    }),
  });

  const SEATS = new Set([ORGANIZER_PLAYER_ID, INSURANCE_PLAYER_ID]);
  const key = ({ from, to, amount }: Transfer) => `${from}>${to}:${amount}`;

  it("give each player their row as it stands, and between them every transfer a player is in", () => {
    fc.assert(
      fc.property(books, (b) => {
        const ids = b.players.map((_, i) =>
          i === 1 && b.hostPlays ? ORGANIZER_PLAYER_ID : `p${i}`,
        );
        const events: LedgerEvent[] = [
          ...b.players.map((p, i) => buy(ids[i] ?? "", 0, p.bought)),
          ...(b.insuranceLeft === undefined
            ? []
            : [
                buy(INSURANCE_PLAYER_ID, 0, 1000),
                leave(INSURANCE_PLAYER_ID, 130, b.insuranceLeft),
              ]),
          ...(b.rakeChips > 0 ? [rake(b.rakeChips)] : []),
          ...b.players.map((p, i) => leave(ids[i] ?? "", 60 + i * 20, p.left)),
        ];
        const base = game({
          chipRatio: b.ratio,
          ...(b.handling && { imbalanceHandling: b.handling }),
          ...(b.owner && { insuranceOwner: b.owner }),
          ...(b.collector && { collectorId: b.collector }),
          ...(b.insuranceLeft !== undefined && { insurance: RULE_30 }),
          ...(b.rakeChips > 0 && { rake: DEFAULT_RAKE_RULE }),
          ...(b.charged && {
            wage: { hourly: cents(2550) },
            tableFee: { amount: cents(3000), minMinutes: 90 },
          }),
          ...(b.waiveFirst && { waivedCharges: [{ playerId: "p0", kind: "table_fee" }] }),
        });
        const first = gameSummary(base, events, context).transfers.slice(0, 1);
        const settled = b.markFirst ? markTransfers(base, first, true, 5) : base;
        const summary = gameSummary(settled, events, context);
        // Names stand for IDs here, so each transfer can be followed back to its people
        const named = new Map(ids.map((id) => [id, `name-${id}`]));
        const idOf = (view: PlayerGameView["transfers"][number]) =>
          view.with === "organizer"
            ? ORGANIZER_PLAYER_ID
            : view.with === "insurance"
              ? INSURANCE_PLAYER_ID
              : (view.withName ?? "").replace(/^name-/, "");
        const views = playerGameViews(settled, summary, named);

        const players = summary.players.filter((p) => p.playerId !== ORGANIZER_PLAYER_ID);
        expect(views.map((v) => v.playerId)).toEqual(players.map((p) => p.playerId));
        for (const view of views) {
          expect(view.result).toEqual(players.find((p) => p.playerId === view.playerId));
          expect(view.basis).toBe(summary.basis);
        }

        // Each transfer once from the side that pays, and once from the side that receives
        const paying: string[] = [];
        const receiving: string[] = [];
        for (const view of views) {
          for (const t of view.transfers) {
            const other = idOf(t);
            const transfer =
              t.direction === "pay"
                ? { from: view.playerId, to: other, amount: t.amount }
                : { from: other, to: view.playerId, amount: t.amount };
            (t.direction === "pay" ? paying : receiving).push(key(transfer));
            if (SEATS.has(other)) (t.direction === "pay" ? receiving : paying).push(key(transfer));
            const kept = summary.transfers.find((s) => key(s) === key(transfer));
            expect(t.done).toBe(kept?.done);
          }
        }
        const withAPlayer = summary.transfers
          .filter(({ from, to }) => !SEATS.has(from) || !SEATS.has(to))
          .map(key)
          .toSorted();
        expect(paying.toSorted()).toEqual(withAPlayer);
        expect(receiving.toSorted()).toEqual(withAPlayer);
      }),
    );
  });
});
