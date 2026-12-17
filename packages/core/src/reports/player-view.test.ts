import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { buy, leave, MIN, rebuy, undo } from "../charges/test-events";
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
import {
  adjustHands,
  gameRecord,
  latestCashOut,
  nextBuyType,
  soleBuyIn,
  summarizeByPlayer,
  undoInsuranceHand,
} from "../ledger";
import { cents } from "../money";
import { chipDifference, markBadDebts, markTransfers } from "../settlement";
import {
  areViewsCurrent,
  copyNames,
  playerGameView,
  playerGameViews,
  recordBoughtChips,
  tableChips,
  viewBasis,
} from "./player-view";
import { gameSummary, settleBooks } from "./summary";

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
  const view = playerGameView(settled, summary, { events, clock }, playerId, names);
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
      basis: viewBasis(summary),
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
      tableBoughtChips: 3000,
      differenceChips: 0,
      result: summary.players.find((p) => p.playerId === "b"),
      plan: "fewest",
      transfers: [
        { direction: "pay", amount: 20000, with: "player", withName: "阿安", done: false },
      ],
      record: [
        { id: expect.any(String), kind: "buy_in", chips: 1000, occurredAt: 0 },
        { id: expect.any(String), kind: "cash_out", chips: 800, occurredAt: 60 * MIN },
      ],
      charges: [],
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

  it("holds the table's Buy-in and chip difference as the settlement page works them out", () => {
    // People bought 3000 and the insurance seat 1000, which is not a Buy-in of the table. The
    // insurance seat lost 400 and 50 went to rake, so 30 fewer chips came off than were bought
    const events = [
      buy(ORGANIZER_PLAYER_ID, 0, 1000),
      buy("a", 0, 1000),
      buy("b", 0, 1000),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      rake(50),
      leave(INSURANCE_PLAYER_ID, 90, 600),
      leave("a", 60, 1500),
      leave("b", 60, 970),
      leave(ORGANIZER_PLAYER_ID, 60, 850),
    ];
    const settled = game({
      imbalanceHandling: "split",
      insurance: RULE_30,
      rake: DEFAULT_RAKE_RULE,
    });
    const books = settleBooks(settled, events, clock);
    const { view } = viewOf(settled, events, "a");
    expect(view.tableBoughtChips).toBe(3000);
    expect(view.differenceChips).toBe(-30);
    // The figures of the settlement page's boxes, from the same books
    const people = books.ledger.filter(
      ({ playerId }) => playerId !== INSURANCE_PLAYER_ID && playerId !== RAKE_PLAYER_ID,
    );
    expect(view.tableBoughtChips).toBe(people.reduce((total, p) => total + p.boughtChips, 0));
    expect(view.differenceChips).toBe(chipDifference(books.ledger));
    expect(tableChips(books)).toEqual({ tableBoughtChips: 3000, differenceChips: -30 });
    // The same on every copy of the game
    const summary = gameSummary(settled, events, context);
    for (const copy of playerGameViews(settled, summary, { events, clock }, names)) {
      expect(copy).toMatchObject({ tableBoughtChips: 3000, differenceChips: -30 });
    }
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
    const events = played();
    const summary = gameSummary(game(), events, context);
    const view = playerGameView(game(), summary, { events, clock }, "b", new Map());
    expect(view).not.toHaveProperty("name");
    expect(view?.transfers[0]).not.toHaveProperty("withName");
  });

  it("makes no copy for the host's own record or for someone not in the game", () => {
    const events = [buy(ORGANIZER_PLAYER_ID, 0, 1000), ...played()];
    const summary = gameSummary(game(), events, context);
    expect(
      playerGameView(game(), summary, { events, clock }, ORGANIZER_PLAYER_ID, names),
    ).toBeUndefined();
    expect(playerGameView(game(), summary, { events, clock }, "nobody", names)).toBeUndefined();
    expect(
      playerGameViews(game(), summary, { events, clock }, names).map((v) => v.playerId),
    ).toEqual(["a", "b", "c"]);
  });

  it("holds the player's own entries of the game's record, oldest first, without whose", () => {
    // A and B buy in together, A tops up and hands two Buy-ins back at once, B steps away and back
    const aIn = buy("a", 0, 1000);
    const bIn = buy("b", 0, 1000);
    const aTop = rebuy("a", 10, 3000);
    const bOut = leave("b", 20, 900);
    const events = [
      aIn,
      bIn,
      aTop,
      bOut,
      undo(aTop, 30),
      rebuy("a", 30, 1000),
      undo(bOut, 40),
      leave("b", 90, 600),
      leave("a", 120, 2400),
    ];
    const settled = game();
    const summary = gameSummary(settled, events, context);
    const record = gameRecord(events);
    for (const playerId of ["a", "b"]) {
      const view = playerGameView(settled, summary, { events, clock }, playerId, names);
      expect(view?.record).toEqual(
        record
          .filter((entry) => entry.playerId === playerId)
          .map(({ playerId: _, ...entry }) => entry),
      );
    }
    const a = playerGameView(settled, summary, { events, clock }, "a", names);
    expect(a?.record?.map(({ kind, chips }) => `${kind} ${chips}`)).toEqual([
      "buy_in 1000",
      "rebuy 3000",
      "reduce 2000",
      "cash_out 2400",
    ]);
    const b = playerGameView(settled, summary, { events, clock }, "b", names);
    expect(b?.record?.map(({ id, kind }) => `${id} ${kind}`)).toEqual([
      `${bIn.id} buy_in`,
      `${bOut.id} cash_out`,
      `${events[6]?.id} return`,
      `${events[7]?.id} cash_out`,
    ]);
    // Nothing of A's reaches B's copy: not an entry, not an ID
    const written = JSON.stringify(b);
    for (const e of events.filter((e) => "playerId" in e && e.playerId === "a")) {
      expect(written).not.toContain(e.id);
    }
    expect(written).not.toContain(events[4]?.id);
  });

  it("holds their time and charges as the settlement page has them, the ones let off marked", () => {
    // Wages go up after the first hour. A is let off that hour only, and B off the table fee
    const wage = {
      hourly: cents(2500),
      unitMinutes: 1 as const,
      rounding: "nearest" as const,
      afterStartSegments: [{ afterHours: 1, hourly: cents(4000) }],
    };
    const settled = game({
      wage,
      tableFee: { amount: cents(5000), minMinutes: 30 },
      waivedCharges: [
        { playerId: "a", kind: "wage", part: "after-1" },
        { playerId: "b", kind: "table_fee" },
      ],
    });
    const events = played();
    const summary = gameSummary(settled, events, context);
    const books = settleBooks(settled, events, clock);
    const a = playerGameView(settled, summary, { events, clock }, "a", names);
    expect(a?.charges).toEqual([
      { kind: "table_fee", amount: 5000, waived: false },
      { kind: "wage", part: "base", hourly: 2500, minutes: 60, amount: 2500, waived: false },
      { kind: "wage", part: "after-1", hourly: 4000, minutes: 60, amount: 4000, waived: true },
    ]);
    const { playerId: _, ...status } = books.statuses.find((s) => s.playerId === "a") ?? {};
    expect(a?.chargeStatus).toEqual(status);
    expect(a?.chargeStatus?.seatedMs).toBe(120 * MIN);
    // What they were let off is not in their row: only the base hour and the table fee are
    expect(a?.result).toMatchObject({ wage: 2500, tableFee: 5000 });
    const b = playerGameView(settled, summary, { events, clock }, "b", names);
    expect(b?.charges).toEqual([
      { kind: "table_fee", amount: 5000, waived: true },
      { kind: "wage", part: "base", hourly: 2500, minutes: 60, amount: 2500, waived: false },
    ]);
    expect(b?.result).toMatchObject({ wage: 2500, tableFee: 0 });
    // Each copy holds its own player's charges, and the settlement page's builder gets them back
    for (const playerId of ["a", "b", "c"]) {
      const view = playerGameView(settled, summary, { events, clock }, playerId, names);
      expect(view?.charges?.map((c) => ({ playerId, ...c }))).toEqual(
        books.charges.filter((c) => c.playerId === playerId),
      );
    }
  });

  it("holds a table fee sat too short for as no charge, with the time still to sit", () => {
    const settled = game({ tableFee: { amount: cents(5000), minMinutes: 70 } });
    const events = played();
    const summary = gameSummary(settled, events, context);
    const b = playerGameView(settled, summary, { events, clock }, "b", names);
    expect(b?.charges).toEqual([]);
    expect(b?.chargeStatus).toMatchObject({ seatedMs: 60 * MIN, tableFee: 0 });
    expect(b?.chargeStatus?.tableFeeShortMs).toBe(10 * MIN);
  });

  it("has no time at the table in a game that charges nothing", () => {
    const { view } = viewOf(game(), played(), "a");
    expect(view.charges).toEqual([]);
    expect(view).not.toHaveProperty("chargeStatus");
  });

  it("gives the player who takes the insurance its result and its share of a split apart", () => {
    // 100 more chips were cashed out than bought, split by win or loss with the seat in it
    const events = [
      buy("a", 0, 1000),
      buy("b", 0, 1000),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      leave("a", 60, 1400),
      leave("b", 60, 500),
      leave(INSURANCE_PLAYER_ID, 130, 1200),
    ];
    const settled = game({
      insurance: RULE_30,
      insuranceOwner: "a",
      imbalanceHandling: "split",
      insuranceInSplit: true,
    });
    const summary = gameSummary(settled, events, context);
    const books = settleBooks(settled, events, clock);
    const a = playerGameView(settled, summary, { events, clock }, "a", names);
    const before = books.chipNets.find((p) => p.playerId === INSURANCE_PLAYER_ID)?.net;
    expect(before).toBe(20000);
    expect(a?.insurance?.beforeSplit).toBe(before);
    expect(a?.insurance?.share).not.toBe(0);
    expect((a?.insurance?.beforeSplit ?? 0) + (a?.insurance?.share ?? 0)).toBe(a?.result.insurance);
    const b = playerGameView(settled, summary, { events, clock }, "b", names);
    expect(b).not.toHaveProperty("insurance");
    expect(b?.result.insurance).toBe(0);
  });

  it("gives no one the insurance where it stays apart or is the host's", () => {
    const events = [
      ...played(),
      buy(INSURANCE_PLAYER_ID, 0, 1000),
      leave(INSURANCE_PLAYER_ID, 130, 1200),
    ];
    for (const insuranceOwner of [INSURANCE_PLAYER_ID, ORGANIZER_PLAYER_ID]) {
      const settled = game({ insurance: RULE_30, insuranceOwner });
      const summary = gameSummary(settled, events, context);
      for (const view of playerGameViews(settled, summary, { events, clock }, names)) {
        expect(view).not.toHaveProperty("insurance");
      }
    }
  });

  /** The parts of a copy that its card's lines are. */
  const LINES = ["record", "chargeStatus", "charges", "insurance"] as const;
  const expectLeftOut = (view: PlayerGameView | undefined, whole: PlayerGameView | undefined) => {
    expect(view?.linesLeftOut).toBe(true);
    for (const field of LINES) expect(view).not.toHaveProperty(field);
    // Everything else is the copy as it was before copies held the lines
    const { linesLeftOut: _, ...rest } = view ?? {};
    const {
      record: __,
      chargeStatus: ___,
      charges: ____,
      insurance: _____,
      ...before
    } = whole ?? {};
    expect(rest).toEqual(before);
  };

  it("writes a player's copy without lines that do not add up to their row, marked", () => {
    const settled = game({ wage: { hourly: cents(2500), unitMinutes: 1, rounding: "nearest" } });
    const events = played();
    const summary = gameSummary(settled, events, context);
    const whole = playerGameViews(settled, summary, { events, clock }, names);
    const wholeOf = (id: string) => whole.find((v) => v.playerId === id);
    const off = {
      ...summary,
      players: summary.players.map((p) => (p.playerId === "a" ? { ...p, wage: cents(1) } : p)),
    };
    const views = playerGameViews(settled, off, { events, clock }, names);
    expectLeftOut(
      views.find((v) => v.playerId === "a"),
      { ...(wholeOf("a") as PlayerGameView), result: off.players[0] as PlayerGameView["result"] },
    );
    // The other copies of the game are whole
    expect(views.filter((v) => v.playerId !== "a")).toEqual(
      whole.filter((v) => v.playerId !== "a"),
    );

    // A record whose Buy-ins are not the chips the row says were bought
    const bought = {
      ...summary,
      players: summary.players.map((p) => (p.playerId === "b" ? { ...p, boughtChips: 2000 } : p)),
    };
    const b = playerGameView(settled, bought, { events, clock }, "b", names);
    expect(b?.linesLeftOut).toBe(true);
    expect(b?.result.boughtChips).toBe(2000);
    // The table's figures are not lines of the row, and a marked copy has them all the same
    expect(b).toMatchObject({ tableBoughtChips: 3000, differenceChips: 0 });
    // A wage let off since the summary was made is not what the summary says
    const waived = {
      ...settled,
      waivedCharges: [{ playerId: "a", kind: "wage" as const, part: "base" as const }],
    };
    expect(playerGameView(waived, summary, { events, clock }, "a", names)?.linesLeftOut).toBe(true);
    expect(playerGameView(waived, summary, { events, clock }, "b", names)).toEqual(wholeOf("b"));
  });

  it("leaves the lines out where the clock is not the summary's: later, or in another zone", () => {
    // Settled without its time, with B still at the table: the app's clock falls back to now
    const wage = { hourly: cents(2500), unitMinutes: 1 as const, rounding: "nearest" as const };
    const events = [buy("a", 0, 1000), buy("b", 0, 1000), leave("a", 60, 1200)];
    // Its clock still running, so B's time goes on until whatever now is
    const { settledAt: _, ...open } = game({
      wage,
      timer: { elapsedMs: 0, runs: [], runningSince: 0 },
    });
    const summary = gameSummary(open, events, context);
    const later = { ...clock, now: clock.now + 60 * MIN };
    const views = playerGameViews(open, summary, { events, clock: later }, names);
    expect(views.find((v) => v.playerId === "b")?.linesLeftOut).toBe(true);
    // A left before either time, so their lines are the same by both
    expect(views.find((v) => v.playerId === "a")).toEqual(
      playerGameView(open, summary, { events, clock }, "a", names),
    );

    // A night rate from 22:00, read in another time zone than the summary was made in
    const night = { ...wage, timeSegments: [{ fromHour: 22, hourly: cents(5000) }] };
    const settled = game({ wage: night });
    const played2 = played();
    const atNight = { ...clock, minuteOfDay: (time: number) => (22 * 60 + time / MIN) % 1440 };
    const made = gameSummary(settled, played2, { ...context, clock: atNight });
    const elsewhere = playerGameViews(settled, made, { events: played2, clock }, names);
    expect(elsewhere.every((v) => v.linesLeftOut === true)).toBe(true);
    expect(
      playerGameViews(settled, made, { events: played2, clock: atNight }, names).some(
        (v) => v.linesLeftOut,
      ),
    ).toBe(false);
  });

  it("refuses a ledger with an event of another game", () => {
    const events = played();
    const summary = gameSummary(game(), events, context);
    const stray = { ...buy("a", 0, 1000), gameId: "h" };
    expect(() =>
      playerGameView(game(), summary, { events: [...events, stray], clock }, "a", names),
    ).toThrow(/not of the game/);
    expect(() =>
      playerGameViews(game(), summary, { events: [...events, stray], clock }, names),
    ).toThrow(/not of the game/);
  });

  it("refuses a summary of another game", () => {
    const summary = gameSummary(game(), played(), context);
    expect(() =>
      playerGameView(game({ id: "h" }), summary, { events: [], clock }, "a", names),
    ).toThrow(/not of the game/);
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
    for (const view of playerGameViews(settled, summary, { events, clock }, names)) {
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

describe("the basis of a copy", () => {
  // As the app makes IDs, and enough players for a game with many transfers
  const ids = Array.from({ length: 9 }, (_, i) => `${i}0000000-0000-4000-8000-00000000000${i}`);
  // Four win 100, 200, 300 and 400 and five lose 200 each
  const events = ids.flatMap((id, i) => [
    buy(id, 0, 1000),
    leave(id, 60, i < 4 ? 1100 + i * 100 : 800),
  ]);
  const copiesOf = (settled: Game) => {
    const summary = gameSummary(settled, events, context);
    return { summary, views: playerGameViews(settled, summary, { events, clock }, new Map()) };
  };

  it.each([
    ["the host", ORGANIZER_PLAYER_ID],
    ["a player", ids[0]],
  ])("is as short, and names no one, however many transfers through %s are marked", (_, to) => {
    const settled = game({ collectorId: to as string });
    const { transfers } = copiesOf(settled).summary;
    expect(transfers.length).toBeGreaterThanOrEqual(8);
    for (let marked = 0; marked <= transfers.length; marked++) {
      const { views } = copiesOf(markTransfers(settled, transfers.slice(0, marked), true, 5));
      expect(views).toHaveLength(ids.length);
      for (const view of views) {
        expect(view.basis).toMatch(/^[0-9a-f]{16}$/);
        const written = JSON.stringify(view);
        for (const other of ids.filter((id) => id !== view.playerId)) {
          expect(written).not.toContain(other);
        }
      }
    }
  });

  it("is the 64-bit FNV-1a hash", () => {
    // The published values of the hash
    expect(viewBasis({ basis: "" })).toBe("cbf29ce484222325");
    expect(viewBasis({ basis: "a" })).toBe("af63dc4c8601ec8c");
    expect(viewBasis({ basis: "foobar" })).toBe("85944171f73967e8");
  });

  it("is another once a transfer is marked or taken back, set down as a bad debt, or the plan changes", () => {
    const settled = game({ collectorId: ORGANIZER_PLAYER_ID });
    const { summary, views } = copiesOf(settled);
    const owed = summary.transfers.filter((t) => t.to === ORGANIZER_PLAYER_ID).slice(0, 1);
    const marked = markTransfers(settled, owed, true, 5);
    const others = [
      marked,
      markBadDebts(settled, owed, true, 5),
      game({ collectorId: ids[0] as string }),
    ];
    for (const other of others) {
      const now = copiesOf(other);
      expect(areViewsCurrent(now.summary, now.views)).toBe(true);
      expect(areViewsCurrent(now.summary, views)).toBe(false);
      expect(areViewsCurrent(summary, now.views)).toBe(false);
    }
    // Taken back, it is the one it was
    expect(areViewsCurrent(copiesOf(markTransfers(marked, owed, false)).summary, views)).toBe(true);
  });
});

describe("areViewsCurrent", () => {
  const events = [buy(ORGANIZER_PLAYER_ID, 0, 100), ...played()];
  const summary = gameSummary(game(), events, context);
  const views = playerGameViews(game(), summary, { events, clock }, names);

  it("holds for one copy a player, cut from a summary with the same basis", () => {
    expect(areViewsCurrent(summary, views)).toBe(true);
    expect(areViewsCurrent(summary, views.toReversed())).toBe(true);
  });

  it("ends with a copy missing, one too many, or one cut from another basis", () => {
    expect(areViewsCurrent(summary, views.slice(1))).toBe(false);
    expect(
      areViewsCurrent(summary, [...views, { playerId: "d", basis: views[0]?.basis ?? "" }]),
    ).toBe(false);
    expect(areViewsCurrent(summary, [...views.slice(1), views[1] as PlayerGameView])).toBe(false);
    expect(
      areViewsCurrent(
        summary,
        views.map((v) => ({ ...v, basis: "old" })),
      ),
    ).toBe(false);
  });

  it("ends with a copy holding its summary's basis as it stands, as copies once did", () => {
    const old = views.map((v) => ({ ...v, basis: summary.basis }));
    expect(areViewsCurrent(summary, old)).toBe(false);
  });

  it("expects copies only of the players asked for", () => {
    const some = views.filter((v) => v.playerId !== "c");
    expect(areViewsCurrent(summary, some, (id) => id !== "c")).toBe(true);
    expect(areViewsCurrent(summary, views, (id) => id !== "c")).toBe(false);
  });

  it("ends with a copy written before copies held the player's record", () => {
    const old = views.map(({ record: _, ...view }) => view);
    expect(areViewsCurrent(summary, old)).toBe(false);
    expect(areViewsCurrent(summary, [...views.slice(1), ...old.slice(0, 1)])).toBe(false);
  });

  it("holds for a copy marked as written without its lines, until the summary changes", () => {
    const marked = views.map(
      ({ record: _, chargeStatus: __, charges: ___, insurance: ____, ...view }) => ({
        ...view,
        linesLeftOut: true as const,
      }),
    );
    expect(areViewsCurrent(summary, marked)).toBe(true);
    expect(areViewsCurrent(summary, [...views.slice(1), ...marked.slice(0, 1)])).toBe(true);
    expect(
      areViewsCurrent(
        summary,
        marked.map((v) => ({ ...v, basis: "old" })),
      ),
    ).toBe(false);
  });

  it("ends with a copy written before copies held the table's Buy-in or chip difference", () => {
    const withoutBought = views.map(({ tableBoughtChips: _, ...view }) => view);
    const withoutDifference = views.map(({ differenceChips: _, ...view }) => view);
    expect(areViewsCurrent(summary, withoutBought)).toBe(false);
    expect(areViewsCurrent(summary, withoutDifference)).toBe(false);
    expect(areViewsCurrent(summary, [...views.slice(1), ...withoutBought.slice(0, 1)])).toBe(false);
    // Marked as written without its lines too: they are not lines, and it is written again
    const marked = views.map(
      ({
        record: _,
        chargeStatus: __,
        charges: ___,
        insurance: ____,
        tableBoughtChips: _____,
        differenceChips: ______,
        ...view
      }) => ({ ...view, linesLeftOut: true as const }),
    );
    expect(areViewsCurrent(summary, marked)).toBe(false);
  });

  it("ends with a copy written before copies held the player's charges", () => {
    const old = views.map(({ charges: _, ...view }) => view);
    expect(areViewsCurrent(summary, old)).toBe(false);
  });

  it("holds for a copy whose player has no entries, so it is not written again and again", () => {
    expect(
      areViewsCurrent(
        summary,
        views.map((view) => ({ ...view, record: [] })),
      ),
    ).toBe(true);
    // A game with no charges has none for anyone, which is not out of date either
    expect(views.every((view) => view.charges?.length === 0)).toBe(true);
    expect(areViewsCurrent(summary, views)).toBe(true);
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
        const views = playerGameViews(settled, summary, { events, clock }, named);

        const players = summary.players.filter((p) => p.playerId !== ORGANIZER_PLAYER_ID);
        expect(views.map((v) => v.playerId)).toEqual(players.map((p) => p.playerId));
        for (const view of views) {
          expect(view.result).toEqual(players.find((p) => p.playerId === view.playerId));
          expect(view.basis).toBe(viewBasis(summary));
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

describe("the table's figures in a player's copy", () => {
  const books = fc.record({
    players: fc.array(
      fc.record({
        bought: fc.integer({ min: 1, max: 50_000 }),
        rebought: fc.integer({ min: 0, max: 20_000 }),
        left: fc.integer({ min: 0, max: 80_000 }),
        // A Buy-in handed back: the rebuy taken off again (reduce), or every Buy-in, the player
        // leaving with nothing (remove)
        handedBack: fc.constantFrom("none", "reduce", "remove"),
      }),
      { minLength: 1, maxLength: 8 },
    ),
    hostPlays: fc.boolean(),
    insuranceLeft: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: undefined }),
    rakeChips: fc.integer({ min: 0, max: 3000 }),
    handling: fc.constantFrom<ImbalanceHandling | undefined>(
      undefined,
      "split",
      "organizer",
      "ignore",
    ),
  });

  it("are the chips the people bought, and cashed out less bought over the seats the balance box counts", () => {
    fc.assert(
      fc.property(books, (b) => {
        const ids = b.players.map((_, i) =>
          i === 1 && b.hostPlays ? ORGANIZER_PLAYER_ID : `p${i}`,
        );
        // The first player always keeps their Buy-ins, so the table is never empty
        const back = (i: number) => (i === 0 ? "none" : (b.players[i]?.handedBack ?? "none"));
        const buys = b.players.map((p, i) => buy(ids[i] ?? "", 0, p.bought));
        const rebuys = b.players.map((p, i) =>
          p.rebought > 0 ? rebuy(ids[i] ?? "", 10, p.rebought) : undefined,
        );
        const handedBack = b.players.flatMap((_, i) => {
          const rebought = rebuys[i];
          const bought = buys[i];
          if (back(i) === "reduce") return rebought ? [undo(rebought, 20)] : [];
          if (back(i) === "remove" && bought) {
            return [undo(bought, 20), ...(rebought ? [undo(rebought, 20)] : [])];
          }
          return [];
        });
        const events: LedgerEvent[] = [
          ...buys,
          ...rebuys.filter((e) => e !== undefined),
          ...handedBack,
          ...(b.insuranceLeft === undefined
            ? []
            : [
                buy(INSURANCE_PLAYER_ID, 0, 1000),
                leave(INSURANCE_PLAYER_ID, 130, b.insuranceLeft),
              ]),
          ...(b.rakeChips > 0 ? [rake(b.rakeChips)] : []),
          // A player whose Buy-ins were all handed back leaves the table with nothing
          ...b.players.flatMap((p, i) =>
            back(i) === "remove" ? [] : [leave(ids[i] ?? "", 60 + i * 20, p.left)],
          ),
        ];
        const settled = game({
          ...(b.handling && { imbalanceHandling: b.handling }),
          ...(b.insuranceLeft !== undefined && { insurance: RULE_30 }),
          ...(b.rakeChips > 0 && { rake: DEFAULT_RAKE_RULE }),
        });
        const summary = gameSummary(settled, events, context);
        const views = playerGameViews(settled, summary, { events, clock }, names);

        // Worked out from the chips alone, over every seat the settlement page's balance box counts:
        // the people, the insurance seat, and the rake seat, which buys nothing and leaves with the rake
        const kept = b.players.map((p, i) => {
          if (back(i) === "remove") return { bought: 0, left: 0 };
          const bought = p.bought + (back(i) === "reduce" ? 0 : p.rebought);
          return { bought, left: p.left };
        });
        const bought = kept.reduce((total, p) => total + p.bought, 0);
        const difference =
          kept.reduce((total, p) => total + p.left - p.bought, 0) +
          (b.insuranceLeft === undefined ? 0 : b.insuranceLeft - 1000) +
          b.rakeChips;
        const { ledger } = settleBooks(settled, events, clock);
        for (const view of views) {
          expect(view.tableBoughtChips).toBe(bought);
          expect(view.differenceChips).toBe(difference);
          expect(view.differenceChips).toBe(chipDifference(ledger));
        }
      }),
    );
  });
});

describe("the charges and insurance in a player's copy", () => {
  /** Wages rise after an hour and are charged by the quarter, so a player can be let off a part. */
  const wage = {
    hourly: cents(2550),
    unitMinutes: 15 as const,
    rounding: "up" as const,
    afterStartSegments: [{ afterHours: 1, hourly: cents(4010) }],
  };
  const parts = ["base", "after-1"] as const;
  const books = fc.record({
    players: fc.array(
      fc.record({
        bought: fc.integer({ min: 1, max: 50_000 }),
        left: fc.integer({ min: 0, max: 80_000 }),
        minutes: fc.integer({ min: 1, max: 300 }),
      }),
      { minLength: 1, maxLength: 8 },
    ),
    hostPlays: fc.boolean(),
    insuranceLeft: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: undefined }),
    handling: fc.constantFrom<ImbalanceHandling | undefined>(undefined, "split", "organizer"),
    owner: fc.constantFrom(undefined, "p0", "p2", INSURANCE_PLAYER_ID, ORGANIZER_PLAYER_ID),
    insuranceInSplit: fc.boolean(),
    collector: fc.constantFrom(undefined, "p1", ORGANIZER_PLAYER_ID),
    charged: fc.boolean(),
    waivers: fc.array(
      fc.record({
        player: fc.integer({ min: 0, max: 7 }),
        part: fc.constantFrom<(typeof parts)[number] | "fee">(...parts, "fee"),
      }),
      { maxLength: 6 },
    ),
  });

  const dueOf = (charges: readonly { amount: number; waived: boolean }[] = []) =>
    charges.reduce((total, c) => (c.waived ? total : total + c.amount), 0);

  it("add up to each player's row, and with the host's to every charge of the game", () => {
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
                leave(INSURANCE_PLAYER_ID, 300, b.insuranceLeft),
              ]),
          ...b.players.map((p, i) => leave(ids[i] ?? "", p.minutes, p.left)),
        ];
        const settled = game({
          ...(b.handling && { imbalanceHandling: b.handling }),
          ...(b.owner && { insuranceOwner: b.owner }),
          ...(b.collector && { collectorId: b.collector }),
          ...(b.insuranceLeft !== undefined && { insurance: RULE_30 }),
          ...(b.insuranceInSplit && { insuranceInSplit: true }),
          ...(b.charged && { wage, tableFee: { amount: cents(3000), minMinutes: 90 } }),
          waivedCharges: b.waivers.map(({ player, part }) =>
            part === "fee"
              ? { playerId: `p${player}`, kind: "table_fee" as const }
              : { playerId: `p${player}`, kind: "wage" as const, part },
          ),
        });
        const summary = gameSummary(settled, events, context);
        const views = playerGameViews(settled, summary, { events, clock }, names);
        const all = settleBooks(settled, events, clock);

        for (const view of views) {
          const { result } = view;
          const wages = view.charges?.filter((c) => c.kind === "wage");
          const fees = view.charges?.filter((c) => c.kind === "table_fee");
          expect(dueOf(wages)).toBe(result.wage);
          expect(dueOf(fees)).toBe(result.tableFee);
          // A part let off is listed, marked, with what it would have come to
          for (const charge of view.charges ?? []) {
            const off = b.waivers.some(
              ({ player, part }) =>
                `p${player}` === view.playerId &&
                (charge.kind === "table_fee" ? part === "fee" : part === charge.part),
            );
            expect(charge.waived).toBe(off);
            expect(charge.amount).toBeGreaterThan(0);
          }
          expect(view.chargeStatus !== undefined).toBe(b.charged);
          if (view.insurance) {
            expect(view.insurance.beforeSplit + view.insurance.share).toBe(result.insurance);
          } else {
            expect(result.insurance).toBe(0);
          }
        }

        // Nothing is lost between the copies: theirs and the host's own row are every charge
        const host = summary.players.find((p) => p.playerId === ORGANIZER_PLAYER_ID);
        const copied = views.reduce((total, v) => total + dueOf(v.charges), 0);
        expect(copied + (host ? host.wage + host.tableFee : 0)).toBe(dueOf(all.charges));
        const owners = views.filter((v) => v.insurance);
        expect(owners.length).toBeLessThanOrEqual(1);
        for (const owner of owners) {
          expect(owner.result.insurance).toBe(
            all.outcome.nets.find((p) => p.playerId === INSURANCE_PLAYER_ID)?.net ?? 0,
          );
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("the record in a player's copy", () => {
  const HAND = 1000;
  const PLAYERS = ["p0", "p1", "p2", "p3"];
  type Op =
    | "buy"
    | "hands"
    | "premium"
    | "undoHand"
    | "remove"
    | "leave"
    | "return"
    | "stack"
    | "again"
    | "pause"
    | "resume"
    | "undoPause";
  /** Each as often as it is worth: a leave ends what a player can do until they return. */
  const weights: [Op, number][] = [
    ["buy", 4],
    ["hands", 4],
    ["premium", 3],
    ["undoHand", 2],
    ["remove", 1],
    ["leave", 2],
    ["return", 3],
    ["stack", 1],
    ["again", 1],
    ["pause", 2],
    ["resume", 2],
    ["undoPause", 1],
  ];
  const op = fc.oneof(
    ...weights.map(([value, weight]) => ({ arbitrary: fc.constant(value), weight })),
  );
  /**
   * The writes the app makes to a player's ledger, each as its page or `core` works it out: a
   * buy-in or rebuy, a change of Buy-ins (`adjustHands`), a Buy-in bought to pay an insurance
   * premium and the hand taken back (`undoInsuranceHand`), a player removed as a mistake, a leave
   * and a return, a stack typed in. `together` writes it in the same change as the one before, as
   * the app does for several players' buy-ins, or the premiums of one insurance hand. And `again`
   * reverses a buy already reversed, as a second device offline can (ADR 0054). A pause and a
   * resume are written whatever the player's state, as two devices offline can, and a pause can be
   * undone (ADR 0062).
   */
  const steps = fc.array(
    fc.record({
      player: fc.integer({ min: 0, max: PLAYERS.length - 1 }),
      op,
      hands: fc.integer({ min: 1, max: 5 }),
      by: fc.boolean(),
      together: fc.boolean(),
    }),
    { minLength: 10, maxLength: 60 },
  );

  type Step = typeof steps extends fc.Arbitrary<(infer S)[]> ? S : never;

  /** Writes the steps from the ledger as it stands before each, as the app would. */
  function ledgerOf(list: Step[]): LedgerEvent[] {
    const events: LedgerEvent[] = [];
    const hands: string[] = [];
    let at = 0;
    let previous: Op | undefined;
    // The players written in the change being made: one write each
    let batch = new Set<number>();
    let id = 0;
    const meta = (occurredAt: number) => ({
      id: `x${++id}`,
      organizerId: "me",
      gameId: "g",
      occurredAt,
    });
    const reversal = (reversedEventId: string, occurredAt: number): LedgerEvent => ({
      ...meta(occurredAt),
      type: "reversal",
      reversedEventId,
    });

    for (const step of list) {
      const playerId = PLAYERS[step.player] ?? "p0";
      // Only buys and premiums of different players are written together
      const joins =
        step.together &&
        previous === step.op &&
        !batch.has(step.player) &&
        (step.op === "buy" || step.op === "premium");
      if (!joins) {
        at += MIN;
        batch = new Set();
      }
      batch.add(step.player);
      previous = step.op;
      const player = summarizeByPlayer(events).find((p) => p.playerId === playerId);
      const seated = player?.seated === true;

      switch (step.op) {
        case "buy":
          if (player && !seated) break;
          events.push({
            ...meta(at),
            type: nextBuyType(events, playerId),
            playerId,
            chips: step.hands * HAND,
          });
          break;
        case "hands": {
          if (!seated) break;
          const change = step.by ? { by: step.hands - 3 } : { to: step.hands };
          const { reversedEventIds, buy: bought } = adjustHands(events, playerId, HAND, change);
          events.push(...reversedEventIds.map((target) => reversal(target, at)));
          if (bought) events.push({ ...meta(at), ...bought, playerId });
          break;
        }
        case "premium": {
          if (!seated) break;
          // A new hand, or the one just written together with it
          const handId = joins ? (hands.at(-1) ?? `h${at}`) : `h${at}`;
          if (hands.at(-1) !== handId) hands.push(handId);
          events.push({ ...meta(at), type: "rebuy", handId, playerId, chips: HAND });
          break;
        }
        case "undoHand": {
          const handId = hands.pop();
          if (handId === undefined) break;
          const undone = undoInsuranceHand(events, handId, HAND);
          events.push(...undone.reversedEventIds.map((target) => reversal(target, at)));
          for (const stack of undone.keptStacks) {
            events.push({ ...meta(at + 1), type: "stack_set", ...stack });
          }
          break;
        }
        case "remove": {
          const sole = soleBuyIn(events, playerId);
          if (sole) events.push(reversal(sole.id, at));
          break;
        }
        case "leave":
          if (!player || !seated) break;
          events.push({ ...meta(at), type: "cash_out", playerId, chips: player.stackChips });
          break;
        case "return": {
          const cashOut = latestCashOut(events, playerId);
          if (cashOut && !seated) events.push(reversal(cashOut.id, at));
          break;
        }
        case "stack":
          if (!seated) break;
          events.push({ ...meta(at), type: "stack_set", playerId, chips: step.hands * 700 });
          break;
        case "again": {
          const undone = events.findLast((e) => {
            if (e.type !== "reversal") return false;
            const target = events.find((t) => t.id === e.reversedEventId);
            return (
              (target?.type === "buy_in" || target?.type === "rebuy") &&
              target.playerId === playerId
            );
          });
          if (undone?.type === "reversal") events.push(reversal(undone.reversedEventId, at));
          break;
        }
        case "pause":
        case "resume":
          events.push({
            ...meta(at),
            type: step.op === "pause" ? "seat_pause" : "seat_resume",
            playerId,
          });
          break;
        case "undoPause": {
          const paused = events.findLast((e) => e.type === "seat_pause" && e.playerId === playerId);
          if (paused) events.push(reversal(paused.id, at));
          break;
        }
      }
    }
    return events;
  }

  const books = fc.record({
    list: steps,
    charged: fc.boolean(),
    waivers: fc.array(
      fc.record({
        player: fc.integer({ min: 0, max: PLAYERS.length - 1 }),
        fee: fc.boolean(),
      }),
      { maxLength: 3 },
    ),
    // One player's row made to differ from their lines, as books worked out otherwise would
    tamper: fc.option(
      fc.record({
        player: fc.nat(),
        field: fc.constantFrom("boughtChips" as const, "wage" as const, "tableFee" as const),
      }),
      { nil: undefined },
    ),
  });

  it("adds up to each row, holds nothing of another player, and is left out alone", () => {
    fc.assert(
      fc.property(books, ({ list, charged, waivers, tamper }) => {
        const events = ledgerOf(list);
        const settled = game({
          ...(charged && {
            wage: { hourly: cents(2550), unitMinutes: 15, rounding: "up" },
            tableFee: { amount: cents(3000), minMinutes: 20 },
          }),
          waivedCharges: waivers.map(({ player, fee }) =>
            fee
              ? { playerId: `p${player}`, kind: "table_fee" as const }
              : { playerId: `p${player}`, kind: "wage" as const, part: "base" as const },
          ),
        });
        const summary = gameSummary(settled, events, context);
        const byId = new Map(events.map((e) => [e.id, e]));
        const ownerOf = (eventId: string) => {
          const event = byId.get(eventId);
          const target = event?.type === "reversal" ? byId.get(event.reversedEventId) : event;
          return target && target.type !== "reversal" ? target.playerId : undefined;
        };
        const views = playerGameViews(settled, summary, { events, clock }, names);
        expect(views.map((v) => v.playerId)).toEqual(summary.players.map((p) => p.playerId));
        for (const view of views) {
          const { result } = view;
          expect(view).not.toHaveProperty("linesLeftOut");
          expect(recordBoughtChips(view.record ?? [])).toBe(result.boughtChips);
          for (const entry of view.record ?? []) expect(ownerOf(entry.id)).toBe(view.playerId);
          const due = (kind: string) =>
            (view.charges ?? [])
              .filter((c) => c.kind === kind && !c.waived)
              .reduce((total, c) => total + c.amount, 0);
          expect(due("wage")).toBe(result.wage);
          expect(due("table_fee")).toBe(result.tableFee);
          // No ID of another player, nor of an event of theirs, is anywhere in the copy
          const written = JSON.stringify(view);
          for (const other of PLAYERS.filter((id) => id !== view.playerId)) {
            expect(written).not.toContain(`"${other}"`);
          }
          for (const event of events) {
            const owner = ownerOf(event.id);
            if (owner !== undefined && owner !== view.playerId) {
              expect(written).not.toContain(`"${event.id}"`);
            }
          }
        }

        if (!tamper || summary.players.length === 0) return;
        const target = summary.players[tamper.player % summary.players.length];
        if (!target) return;
        const off = {
          ...summary,
          players: summary.players.map((p) =>
            p === target ? { ...p, [tamper.field]: p[tamper.field] + 1 } : p,
          ),
        };
        const marked = playerGameViews(settled, off, { events, clock }, names);
        for (const view of marked) {
          if (view.playerId !== target.playerId) {
            expect(view).toEqual(views.find((v) => v.playerId === view.playerId));
            continue;
          }
          expect(view.linesLeftOut).toBe(true);
          for (const field of ["record", "chargeStatus", "charges", "insurance"]) {
            expect(view).not.toHaveProperty(field);
          }
          expect(view.result).toEqual({ ...target, [tamper.field]: target[tamper.field] + 1 });
        }
      }),
      { numRuns: 300 },
    );
  });

  it("leaves pauses out, so a copy's record is the one written without them", () => {
    const PAUSE_KINDS = new Set(["pause", "resume", "pause_undo", "resume_undo"]);
    fc.assert(
      fc.property(books, ({ list }) => {
        const events = ledgerOf(list);
        const byId = new Map(events.map((e) => [e.id, e]));
        const isPause = (e: LedgerEvent | undefined) =>
          e?.type === "seat_pause" || e?.type === "seat_resume";
        const chipsOnly = events.filter(
          (e) => !isPause(e) && !(e.type === "reversal" && isPause(byId.get(e.reversedEventId))),
        );
        const settled = game({
          wage: { hourly: cents(2550), unitMinutes: 15, rounding: "up" },
          tableFee: { amount: cents(3000), minMinutes: 20 },
        });
        const views = playerGameViews(
          settled,
          gameSummary(settled, events, context),
          { events, clock },
          names,
        );
        const plain = playerGameViews(
          settled,
          gameSummary(settled, chipsOnly, context),
          { events: chipsOnly, clock },
          names,
        );
        expect(views.map((v) => v.playerId)).toEqual(plain.map((v) => v.playerId));
        views.forEach((view, i) => {
          expect(view).not.toHaveProperty("linesLeftOut");
          expect(view.record?.some((entry) => PAUSE_KINDS.has(entry.kind))).toBe(false);
          expect(view.record).toEqual(plain[i]?.record);
          expect(view.result.boughtChips).toBe(plain[i]?.result.boughtChips);
        });
      }),
      { numRuns: 300 },
    );
  });
});

describe("copyNames", () => {
  const named = (id: string, name: string) => ({
    id,
    organizerId: "me",
    name,
    initials: "x",
    createdAt: 1,
  });
  const library = [named("a", "小王"), named("b", "小王"), named("c", "小白"), named("d", "小王")];

  it("names players as the game does, and one not in it plainly", () => {
    const events = [buy("b", 0, 1000), buy("a", 1, 1000), buy("c", 2, 1000)];
    expect([...copyNames(events, library)].toSorted()).toEqual([
      ["a", "小王_1"],
      ["b", "小王"],
      ["c", "小白"],
      ["d", "小王"],
    ]);
  });

  it("leaves the host's own record out of telling namesakes apart, as the game does", () => {
    const events = [buy(ORGANIZER_PLAYER_ID, 0, 1000), buy("a", 1, 1000)];
    const names = copyNames(events, [named(ORGANIZER_PLAYER_ID, "小王"), ...library]);
    expect(names.get("a")).toBe("小王");
    expect(names.get(ORGANIZER_PLAYER_ID)).toBe("小王");
  });
});
