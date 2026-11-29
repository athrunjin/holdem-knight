/**
 * The seed's standard scenario: the books of host A 「老王」 and of player C 「阿杰K」, made the way
 * the app makes them. Each game is a ledger of events and a game record; a settled one gets its
 * summary and its players' copies from `core` (`settleBooks` through `gameSummary`, and
 * `playerGameViews`) with the app's own clock and day, as `followGame` writes them. No figure is
 * typed in: where a game must come to an amount, its rake is worked out from what the rest
 * comes to, and the result is checked against the summary again.
 */
import {
  type ChipEvent,
  cents,
  DEFAULT_RAKE_RULE,
  type Game,
  type GameSummary,
  INCOME_ITEMS,
  INSURANCE_PLAYER_ID,
  type InsuranceRule,
  type LedgerEvent,
  markBadDebts,
  markTransfers,
  ORGANIZER_COLLECTOR,
  ORGANIZER_PLAYER_ID,
  type OrganizerId,
  type Player,
  type PlayerGameView,
  playerGameViews,
  RAKE_PLAYER_ID,
  RULE_30,
  settleBooks,
  gameSummary as summaryOf,
  type TableFeeRule,
  type WageRule,
} from "@holdem-knight/core";
import { chargeClock } from "@/lib/charges";
import { gameDay } from "@/lib/game-day";
import { toInitials } from "@/lib/pinyin";

const MINUTE = 60_000;
const ZONE = "Asia/Shanghai";

/** The record of A's that is assigned to C. */
export const C_RECORD_ID = "p-ajie";

const A_PLAYERS = {
  [C_RECORD_ID]: "阿杰",
  "p-xiaobai": "小白",
  "p-daliu": "大刘",
  "p-laochen": "老陈",
  "p-pangzi": "胖子",
} as const;

const C_PLAYERS = { "p-xiaoyu": "小雨", "p-ahu": "阿虎" } as const;

type Seat = string;

export type GameState = "open" | "settling" | "settled";

/** One game as the seed made it, and what a spec names its row by. */
export interface SeededGame {
  readonly id: string;
  readonly name: string;
  readonly state: GameState;
  readonly game: Game;
  readonly events: readonly LedgerEvent[];
  readonly summary?: GameSummary;
  readonly views: readonly PlayerGameView[];
}

export interface SeededBooks {
  readonly players: readonly Player[];
  readonly games: readonly SeededGame[];
}

/** 19:00 in Shanghai, `daysAgo` days before the day `now` falls on there. */
function eveningOf(now: number, daysAgo: number): number {
  const day = gameDay({ createdAt: now, timeZone: ZONE });
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  // 19:00 in Shanghai is 11:00 UTC
  return Date.UTC(year, month - 1, date - daysAgo, 11, 0);
}

interface Setup {
  readonly id: string;
  readonly name: string;
  readonly space: OrganizerId;
  readonly start: number;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  readonly buyInBigBlinds: number;
  /** Chips to the amount */
  readonly ratio: { readonly chips: number; readonly amount: number };
  readonly insurance?: InsuranceRule;
  readonly insuranceOwner?: string;
  readonly tableFee?: TableFeeRule;
  readonly wage?: WageRule;
  readonly rake?: true;
  readonly imbalanceHandling?: Game["imbalanceHandling"];
  readonly collectorId?: string;
}

/** A game's ledger as it is recorded at the table, minute by minute after its start. */
function table(setup: Setup) {
  const events: LedgerEvent[] = [];
  const handChips = setup.bigBlindChips * setup.buyInBigBlinds;
  const meta = (minute: number) => ({
    id: `${setup.id}-e${String(events.length + 1).padStart(2, "0")}`,
    organizerId: setup.space,
    gameId: setup.id,
    occurredAt: setup.start + Math.round(minute * MINUTE),
  });
  const chips =
    (type: "buy_in" | "rebuy" | "cash_out") => (seat: Seat, minute: number, count: number) => {
      events.push({ ...meta(minute), type, playerId: seat, chips: count });
    };
  return {
    events,
    handChips,
    /** A first buy-in of `hands` hands */
    buyIn: (seat: Seat, minute: number, hands = 1) =>
      chips("buy_in")(seat, minute, hands * handChips),
    rebuy: (seat: Seat, minute: number, hands = 1) =>
      chips("rebuy")(seat, minute, hands * handChips),
    cashOut: chips("cash_out"),
    rake: (minute: number, count: number) => {
      events.push({ ...meta(minute), type: "rake", playerId: RAKE_PLAYER_ID, chips: count });
    },
    /** An insurance bought on the river and settled a minute later */
    insurance: (
      seat: Seat,
      minute: number,
      premium: number,
      oddsHundredths: number,
      hit: boolean,
    ) => {
      const payoutChips = (premium * oddsHundredths) / 100;
      const buy = { ...meta(minute), type: "insurance_buy" as const };
      events.push({
        ...buy,
        playerId: seat,
        chips: premium,
        payoutChips,
        outs: 4,
        oddsHundredths,
        street: "river",
      });
      events.push({
        ...meta(minute + 1),
        type: "insurance_settle",
        purchaseId: buy.id,
        playerId: seat,
        hit,
        chips: hit ? payoutChips : 0,
      });
    },
  };
}

function gameOf(setup: Setup, status: GameState, endMinute?: number): Game {
  const { id, space, start, ratio, rake, name: _name, ...rest } = setup;
  const settledAt = endMinute === undefined ? undefined : start + endMinute * MINUTE;
  return {
    id,
    organizerId: space,
    currency: "CNY",
    smallBlindChips: rest.smallBlindChips,
    bigBlindChips: rest.bigBlindChips,
    chipRatio: { chips: ratio.chips, amount: cents(ratio.amount) },
    buyInBigBlinds: rest.buyInBigBlinds,
    handChips: rest.bigBlindChips * rest.buyInBigBlinds,
    status,
    createdAt: start,
    timeZone: ZONE,
    ...(rest.insurance && { insurance: rest.insurance }),
    ...(rest.insuranceOwner && { insuranceOwner: rest.insuranceOwner }),
    ...(rest.tableFee && { tableFee: rest.tableFee }),
    ...(rest.wage && { wage: rest.wage }),
    ...(rake && { rake: DEFAULT_RAKE_RULE }),
    ...(rest.imbalanceHandling && { imbalanceHandling: rest.imbalanceHandling }),
    ...(rest.collectorId && { collectorId: rest.collectorId }),
    // The clock ran from the start to the end, or still runs
    timer:
      settledAt === undefined
        ? { elapsedMs: 0, runningSince: start }
        : { elapsedMs: settledAt - start, runs: [{ from: start, to: settledAt }] },
    ...(status === "settled" && settledAt !== undefined && { settledAt }),
  };
}

/** What a settled game came to for its host, as the games list adds it up (`revenueOf`). */
export function hostFigure(summary: GameSummary) {
  const own = summary.players.find(({ playerId }) => playerId === ORGANIZER_PLAYER_ID);
  const parts = {
    asPlayer: (own?.total ?? 0) - (own?.share ?? 0),
    ...Object.fromEntries(INCOME_ITEMS.map((item) => [item, summary.income[item] as number])),
    shared: (own?.share ?? 0) + summary.absorbed,
  } as Record<"asPlayer" | "insurance" | "wage" | "tableFee" | "rake" | "shared", number>;
  const total = Object.values(parts).reduce((all, amount) => all + amount, 0);
  return { total: cents(total), parts };
}

interface Settle {
  /** Transfers left open, by who pays */
  readonly owed?: readonly string[];
  /** Whose open transfer to the organizer is set down as a bad debt */
  readonly bad?: string;
}

/**
 * Settles a game as the settlement page does: its transfers from `settleBooks`, all marked as made
 * but the ones left owed, then its summary and copies as `followGame` writes them.
 */
function settled(
  game: Game,
  events: readonly LedgerEvent[],
  players: readonly Player[],
  { owed = [], bad: badSeat }: Settle = {},
): { game: Game; summary: GameSummary; views: PlayerGameView[] } {
  const clock = chargeClock(game);
  const { transfers } = settleBooks(game, events, clock);
  const at = game.settledAt ?? clock.now;
  const made = transfers.filter(({ from }) => !owed.includes(from));
  const open = transfers.filter(({ from }) => owed.includes(from));
  let marked = markTransfers(game, made, true, at + 10 * MINUTE);
  const bad = open.find(({ from, to }) => from === badSeat && to === ORGANIZER_COLLECTOR);
  if (bad) marked = markBadDebts(marked, [bad], true, at + 20 * MINUTE);
  if (open.length === 0) marked = { ...marked, allReceived: true };
  const summary = summaryOf(marked, events, { clock, day: gameDay(marked) });
  const names = new Map(players.map(({ id, name }) => [id, name]));
  const views = playerGameViews(marked, summary, { events, clock }, names).filter(({ playerId }) =>
    names.has(playerId),
  );
  return { game: marked, summary, views };
}

/**
 * A settled game whose host figure is `target` cents: the rest is played out, then the rake is what
 * is left, taken off the biggest winner's cash-out so the table still balances.
 */
function settledAt(
  setup: Setup & { readonly rake: true },
  target: number,
  play: (t: ReturnType<typeof table>) => number,
  players: readonly Player[],
): SeededGame {
  const centsPerChip = setup.ratio.amount / setup.ratio.chips;
  const draft = table(setup);
  const end = play(draft);
  const without = settled(gameOf(setup, "settled", end), draft.events, players).summary;
  const rakeChips = (target - hostFigure(without).total) / centsPerChip;
  if (!Number.isInteger(rakeChips) || rakeChips <= 0) {
    throw new Error(`${setup.id}: no whole rake in chips gives ${target} cents`);
  }
  const winner = draft.events
    .filter((e): e is ChipEvent => e.type === "cash_out")
    .reduce((best, e) => (e.chips > best.chips ? e : best));
  const events: LedgerEvent[] = draft.events.map((e) =>
    e === winner ? { ...winner, chips: winner.chips - rakeChips } : e,
  );
  // Taken from the pots during the game, in a few hands
  const hands = 4;
  for (let hand = 0; hand < hands; hand++) {
    const chips = Math.floor(rakeChips / hands) + (hand < rakeChips % hands ? 1 : 0);
    events.push({
      id: `${setup.id}-r${hand + 1}`,
      organizerId: setup.space,
      gameId: setup.id,
      occurredAt: setup.start + (30 + hand * 30) * MINUTE,
      type: "rake",
      playerId: RAKE_PLAYER_ID,
      chips,
    });
  }
  const done = settled(gameOf(setup, "settled", end), events, players);
  const figure = hostFigure(done.summary).total;
  if (figure !== target) throw new Error(`${setup.id}: came to ${figure} cents, not ${target}`);
  return { id: setup.id, name: setup.name, state: "settled", events, ...done };
}

function plain(
  setup: Setup,
  state: GameState,
  play: (t: ReturnType<typeof table>) => number | undefined,
  players: readonly Player[],
  settle?: Settle,
): SeededGame {
  const t = table(setup);
  const end = play(t);
  const game = gameOf(setup, state, end);
  if (state !== "settled") {
    return { id: setup.id, name: setup.name, state, game, events: t.events, views: [] };
  }
  const done = settled(game, t.events, players, settle);
  return { id: setup.id, name: setup.name, state, events: t.events, ...done };
}

function recordsOf(space: OrganizerId, names: Record<string, string>, own: string, at: number) {
  const players: Player[] = [ORGANIZER_PLAYER_ID, ...Object.keys(names)].map((id, index) => {
    const name = id === ORGANIZER_PLAYER_ID ? own : (names[id] as string);
    return {
      id,
      organizerId: space,
      name,
      initials: toInitials(name),
      createdAt: at + index,
      // The own record is numbered as the app numbers it, first
      number: index + 1,
    };
  });
  return players;
}

const FEE: TableFeeRule = { amount: cents(5000), minMinutes: 30 };
const WAGE: WageRule = { hourly: cents(3000) };

/** Host A's books: eight games, one record (阿杰) to assign to C. */
export function hostBooks(space: OrganizerId, now: number): SeededBooks {
  const players = recordsOf(space, A_PLAYERS, "老王", eveningOf(now, 30));
  const base = {
    space,
    smallBlindChips: 50,
    bigBlindChips: 100,
    buyInBigBlinds: 100,
    // 10 chips to ¥1, so a rake in chips comes to any amount in ten cents
    ratio: { chips: 10, amount: 100 },
  };
  const four = {
    insurance: RULE_30,
    tableFee: FEE,
    wage: WAGE,
    rake: true as const,
  };
  const games: SeededGame[] = [];

  games.push(
    settledAt(
      { ...base, ...four, id: "g1", name: "四项 +¥5,002.10", start: eveningOf(now, 2) },
      cents(500210),
      (t) => {
        t.buyIn(INSURANCE_PLAYER_ID, 0, 1);
        t.buyIn(C_RECORD_ID, 0, 3);
        t.buyIn("p-xiaobai", 1, 3);
        t.buyIn("p-daliu", 2, 3);
        t.buyIn("p-laochen", 3, 3);
        t.insurance("p-xiaobai", 90, 500, 800, false);
        t.cashOut("p-laochen", 170, 5000);
        t.cashOut("p-daliu", 175, 14000);
        t.cashOut("p-xiaobai", 178, 50000);
        t.cashOut(C_RECORD_ID, 179, 50500);
        t.cashOut(INSURANCE_PLAYER_ID, 180, 10500);
        return 180;
      },
      players,
    ),
  );

  games.push(
    settledAt(
      {
        ...base,
        ...four,
        id: "g2",
        name: "四项 十个字",
        start: eveningOf(now, 3),
        smallBlindChips: 5000,
        bigBlindChips: 10000,
      },
      cents(125000230),
      (t) => {
        t.buyIn(INSURANCE_PLAYER_ID, 0, 1);
        t.buyIn("p-xiaobai", 0, 10);
        t.buyIn("p-daliu", 1, 10);
        t.buyIn("p-laochen", 2, 10);
        t.buyIn("p-pangzi", 3, 10);
        t.insurance("p-daliu", 100, 40000, 500, false);
        t.cashOut("p-pangzi", 200, 0);
        t.cashOut("p-laochen", 205, 4_000_000);
        t.cashOut("p-daliu", 210, 8_960_000);
        t.cashOut("p-xiaobai", 215, 27_000_000);
        t.cashOut(INSURANCE_PLAYER_ID, 220, 1_040_000);
        return 220;
      },
      players,
    ),
  );

  // C takes the insurance, pays wage and table fee, and has a share of a split difference
  games.push(
    plain(
      {
        ...base,
        id: "g3",
        name: "三项 阿杰拿保险",
        start: eveningOf(now, 4),
        insurance: RULE_30,
        insuranceOwner: C_RECORD_ID,
        tableFee: FEE,
        wage: WAGE,
        imbalanceHandling: "split",
      },
      "settled",
      (t) => {
        t.buyIn(INSURANCE_PLAYER_ID, 0, 1);
        t.buyIn(C_RECORD_ID, 0, 2);
        t.buyIn("p-xiaobai", 1, 2);
        t.buyIn("p-pangzi", 2, 2);
        t.insurance("p-pangzi", 80, 1000, 400, false);
        t.cashOut("p-pangzi", 150, 6000);
        t.cashOut("p-xiaobai", 160, 17000);
        // 300 chips more than bought: the winners give them up
        t.cashOut(C_RECORD_ID, 170, 36300);
        t.cashOut(INSURANCE_PLAYER_ID, 171, 11000);
        return 171;
      },
      players,
    ),
  );

  games.push(
    plain(
      { ...base, id: "g4", name: "一项 抽水", start: eveningOf(now, 5), rake: true },
      "settled",
      (t) => {
        t.buyIn(ORGANIZER_PLAYER_ID, 0, 2);
        t.buyIn(C_RECORD_ID, 1, 2);
        t.buyIn("p-daliu", 2, 2);
        t.rake(60, 800);
        t.cashOut("p-daliu", 150, 9000);
        t.cashOut(C_RECORD_ID, 155, 26200);
        t.cashOut(ORGANIZER_PLAYER_ID, 160, 24000);
        return 160;
      },
      players,
    ),
  );

  games.push(
    plain(
      { ...base, id: "g5", name: "无选项", start: eveningOf(now, 6) },
      "settled",
      (t) => {
        t.buyIn(ORGANIZER_PLAYER_ID, 0, 1);
        t.buyIn(C_RECORD_ID, 1, 1);
        t.buyIn("p-laochen", 2, 1);
        t.cashOut("p-laochen", 120, 4500);
        t.cashOut(C_RECORD_ID, 125, 7000);
        t.cashOut(ORGANIZER_PLAYER_ID, 130, 18500);
        return 130;
      },
      players,
    ),
  );

  // Two still owe the organizer, and one of them is set down as a bad debt: its wage is still to
  // come in, so 收益 lists it too
  games.push(
    plain(
      {
        ...base,
        id: "g6",
        name: "未结清 坏账",
        start: eveningOf(now, 7),
        wage: WAGE,
        collectorId: ORGANIZER_COLLECTOR,
      },
      "settled",
      (t) => {
        t.buyIn("p-xiaobai", 0, 2);
        t.buyIn("p-daliu", 1, 2);
        t.buyIn("p-pangzi", 2, 1);
        t.cashOut("p-pangzi", 140, 9800);
        t.cashOut("p-daliu", 145, 12000);
        t.cashOut("p-xiaobai", 150, 28200);
        return 150;
      },
      players,
      // The bad debt is less than the wage, so some of the income is still to come in
      { owed: ["p-pangzi", "p-daliu"], bad: "p-pangzi" },
    ),
  );

  games.push(
    plain(
      { ...base, id: "g7", name: "进行中", start: now - 90 * MINUTE },
      "open",
      (t) => {
        t.buyIn(C_RECORD_ID, 0, 1);
        t.buyIn("p-xiaobai", 1, 1);
        t.buyIn("p-daliu", 2, 1);
        return undefined;
      },
      players,
    ),
  );

  games.push(
    plain(
      { ...base, id: "g8", name: "结算中", start: eveningOf(now, 1), wage: WAGE },
      "settling",
      (t) => {
        t.buyIn("p-laochen", 0, 1);
        t.buyIn("p-pangzi", 1, 1);
        t.cashOut("p-pangzi", 100, 4000);
        t.cashOut("p-laochen", 120, 16000);
        return 120;
      },
      players,
    ),
  );

  return { players, games };
}

/** Player C's own books: one settled game they hosted and played in. */
export function playerBooks(space: OrganizerId, now: number): SeededBooks {
  const players = recordsOf(space, C_PLAYERS, "阿杰K", eveningOf(now, 20));
  const game = plain(
    {
      id: "c1",
      name: "阿杰K 自己的局",
      space,
      start: eveningOf(now, 8),
      smallBlindChips: 1,
      bigBlindChips: 2,
      buyInBigBlinds: 100,
      ratio: { chips: 1, amount: 100 },
    },
    "settled",
    (t) => {
      t.buyIn(ORGANIZER_PLAYER_ID, 0, 1);
      t.buyIn("p-xiaoyu", 1, 1);
      t.buyIn("p-ahu", 2, 1);
      t.cashOut("p-ahu", 100, 50);
      t.cashOut("p-xiaoyu", 110, 230);
      t.cashOut(ORGANIZER_PLAYER_ID, 120, 320);
      return 120;
    },
    players,
  );
  return { players, games: [game] };
}
