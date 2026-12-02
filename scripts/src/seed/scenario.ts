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
  type Currency,
  cents,
  chargeStatuses,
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
  type PlayerChargeStatus,
  type PlayerGameView,
  pausedSpans,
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
  /** A game with players' pauses: what `core` gives at seed time, with and without them */
  readonly live?: LiveFigures;
}

/** The pauses of a game in progress and each player's time and charges, as `core` gives them. */
export interface LiveFigures {
  /** When they were worked out: the seed's `now` */
  readonly at: number;
  readonly pauses: Record<string, readonly { readonly from: number; readonly to?: number }[]>;
  readonly statuses: readonly PlayerChargeStatus[];
  /** The same ledger without the pause events */
  readonly withoutPauses: readonly PlayerChargeStatus[];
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
  /** CNY where none is given */
  readonly currency?: Currency;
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
    /** A seated player's time paused or started again (ADR 0062) */
    pause: (seat: Seat, minute: number) => {
      events.push({ ...meta(minute), type: "seat_pause", playerId: seat });
    },
    resume: (seat: Seat, minute: number) => {
      events.push({ ...meta(minute), type: "seat_resume", playerId: seat });
    },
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
    currency: setup.currency ?? "CNY",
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

/** By the minute, rounded to the nearest: every minute at the table shows in what is owed. */
const MINUTE_WAGE: WageRule = { hourly: cents(3000), unitMinutes: 1, rounding: "nearest" };

/**
 * A game in progress whose clock keeps its runs, so it counts time as a current game does, with
 * players paused: 小白 for a while, and 大刘 still.
 */
function pausedGame(setup: Setup, players: readonly Player[], now: number): SeededGame {
  const t = table(setup);
  t.buyIn(C_RECORD_ID, 0, 1);
  t.buyIn("p-xiaobai", 1, 1);
  t.buyIn("p-daliu", 2, 1);
  t.pause("p-xiaobai", 30);
  t.resume("p-xiaobai", 50);
  t.pause("p-daliu", 100);
  const game: Game = {
    ...gameOf(setup, "open"),
    timer: { elapsedMs: 0, runningSince: setup.start, runs: [] },
  };
  const named = new Set(players.map(({ id }) => id));
  const unknown = t.events.find((e) => e.type !== "reversal" && !named.has(e.playerId));
  if (unknown) throw new Error(`${setup.id}: ${unknown.id} is of no record`);
  const clock = { ...chargeClock(game), now };
  const chipsOnly = t.events.filter((e) => e.type !== "seat_pause" && e.type !== "seat_resume");
  return {
    id: setup.id,
    name: setup.name,
    state: "open",
    game,
    events: t.events,
    views: [],
    live: {
      at: now,
      pauses: Object.fromEntries(pausedSpans(t.events)),
      statuses: chargeStatuses(game, t.events, clock),
      withoutPauses: chargeStatuses(game, chipsOnly, clock),
    },
  };
}

/** Host A's books: thirteen games, one record (阿杰) to assign to C. */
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

  // Settled games at two of the blinds a new game offers, two each, one of them at a second
  // ratio: A's 牌局 then has 盲注 and 比例 as well as 未结清 and 设置
  const picks = (id: string, daysAgo: number, small: number, big: number, chips = 10) => ({
    ...base,
    id,
    name: `${small}/${big} ${chips}:1`,
    start: eveningOf(now, daysAgo),
    smallBlindChips: small,
    bigBlindChips: big,
    ratio: { chips, amount: 100 },
  });
  games.push(
    plain(
      { ...picks("g9", 9, 5, 10), wage: WAGE },
      "settled",
      (t) =>
        playOut(t, [
          [C_RECORD_ID, 2, 12],
          ["p-xiaobai", 2, -5],
          ["p-daliu", 2, -7],
        ]),
      players,
    ),
    plain(
      { ...picks("g10", 10, 5, 10), tableFee: FEE },
      "settled",
      (t) =>
        playOut(t, [
          [C_RECORD_ID, 2, -3],
          ["p-laochen", 2, 8],
          ["p-pangzi", 2, -5],
        ]),
      players,
    ),
    plain(
      picks("g11", 11, 10, 20),
      "settled",
      (t) =>
        playOut(t, [
          [C_RECORD_ID, 2, 12],
          ["p-xiaobai", 2, -7],
          ["p-daliu", 2, -5],
        ]),
      players,
    ),
    plain(
      picks("g12", 12, 10, 20, 5),
      "settled",
      (t) =>
        playOut(t, [
          [C_RECORD_ID, 2, -10],
          ["p-pangzi", 2, 10],
        ]),
      players,
    ),
  );

  games.push(
    pausedGame(
      {
        ...base,
        id: "g13",
        name: "暂停中",
        start: now - 120 * MINUTE,
        wage: MINUTE_WAGE,
        tableFee: FEE,
      },
      players,
      now,
    ),
  );

  return { players, games };
}

/**
 * Each seat buys in for its hands at the start and cashes out with its result in tenths of a
 * hand: the results add up to nothing, so the table balances. Returns the minute it ends.
 */
function playOut(
  t: ReturnType<typeof table>,
  seats: readonly (readonly [seat: Seat, hands: number, tenths: number])[],
): number {
  const total = seats.reduce((all, [, , tenths]) => all + tenths, 0);
  if (total !== 0) throw new Error(`The results add up to ${total} tenths of a hand, not 0`);
  seats.forEach(([seat, hands], index) => {
    t.buyIn(seat, index, hands);
  });
  seats.forEach(([seat, hands, tenths], index) => {
    const chips = hands * t.handChips + (tenths * t.handChips) / 10;
    if (chips < 0) throw new Error(`${seat} cashes out ${chips} chips`);
    t.cashOut(seat, 150 + index * 5, chips);
  });
  return 150 + seats.length * 5;
}

/** One settled game at another host's, with C's record in it. */
export interface OtherGame {
  readonly id: string;
  readonly currency?: Currency;
  readonly blinds: readonly [small: number, big: number];
  /** Chips to ¥1 (or $1) */
  readonly chips: number;
  readonly daysAgo: number;
  /** C's result and the other player's, in tenths of a hand; the host's own seat takes the rest */
  readonly tenths: readonly [record: number, guest: number];
}

/**
 * The games at the other hosts', by the account's key in `OTHER_HOSTS`. Across them and A's and
 * C's own, C's CNY games have all six blinds a new game offers and all four ratios; h8's are in
 * AUD only, at one ratio, so it is no host to choose in CNY and AUD has no 比例.
 */
export const OTHER_HOST_GAMES: Record<string, readonly OtherGame[]> = {
  h1: [
    { id: "h1-1", blinds: [1, 1], chips: 1, daysAgo: 9, tenths: [6, -2] },
    { id: "h1-2", blinds: [5, 5], chips: 1, daysAgo: 14, tenths: [-4, 1] },
  ],
  h2: [
    { id: "h2-1", blinds: [10, 10], chips: 20, daysAgo: 10, tenths: [3, -8] },
    { id: "h2-2", blinds: [5, 10], chips: 10, daysAgo: 15, tenths: [-5, 2] },
  ],
  h3: [{ id: "h3-1", blinds: [1, 2], chips: 1, daysAgo: 11, tenths: [7, -3] }],
  h4: [{ id: "h4-1", blinds: [10, 20], chips: 20, daysAgo: 12, tenths: [-6, 9] }],
  h5: [{ id: "h5-1", blinds: [1, 1], chips: 5, daysAgo: 13, tenths: [2, 2] }],
  h6: [{ id: "h6-1", blinds: [5, 5], chips: 1, daysAgo: 16, tenths: [-1, -4] }],
  h7: [{ id: "h7-1", blinds: [10, 10], chips: 10, daysAgo: 17, tenths: [9, -9] }],
  h8: [
    { id: "h8-1", currency: "AUD", blinds: [1, 2], chips: 1, daysAgo: 18, tenths: [4, -1] },
    { id: "h8-2", currency: "AUD", blinds: [5, 10], chips: 1, daysAgo: 19, tenths: [-3, 5] },
  ],
};

const OTHER_PLAYERS = { [C_RECORD_ID]: "阿杰", "p-aming": "阿明" } as const;

/** Another host's books: its own seat, C's record (also `C_RECORD_ID`) and a guest, settled games. */
export function otherHostBooks(
  space: OrganizerId,
  hostName: string,
  plan: readonly OtherGame[],
  now: number,
): SeededBooks {
  const players = recordsOf(space, OTHER_PLAYERS, hostName, eveningOf(now, 30));
  const games = plan.map(({ id, currency, blinds: [small, big], chips, daysAgo, tenths }) =>
    plain(
      {
        id,
        name: `${small}/${big} ${chips}:1${currency ? ` ${currency}` : ""}`,
        space,
        ...(currency && { currency }),
        start: eveningOf(now, daysAgo),
        smallBlindChips: small,
        bigBlindChips: big,
        buyInBigBlinds: 100,
        ratio: { chips, amount: 100 },
      },
      "settled",
      (t) =>
        playOut(t, [
          [C_RECORD_ID, 2, tenths[0]],
          ["p-aming", 2, tenths[1]],
          [ORGANIZER_PLAYER_ID, 2, -tenths[0] - tenths[1]],
        ]),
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

/** A row as a newer version writes it: what this version's schemas refuse (ADR 0061). */
export interface FutureRow {
  readonly table: "games" | "ledger_events" | "insurance_hands";
  readonly id: string;
  readonly data: Record<string, unknown>;
}

/** What `pnpm seed:local --future` adds to host A's books, after the standard scenario. */
export interface FutureBooks {
  /** An open game with insurance on and a few buy-ins, written by this version */
  readonly f1: SeededGame;
  /** f1's newer event and insurance hand, and a game f2 with a newer status */
  readonly rows: readonly FutureRow[];
}

/**
 * Records from a newer version in host A's books: `f1` is read-only on this version (a ledger
 * event of a type it does not know, and an insurance hand at a step it does not know), and `f2`,
 * a game with a status it does not know, cannot be read at all.
 */
export function futureBooks(space: OrganizerId, now: number): FutureBooks {
  const players = recordsOf(space, A_PLAYERS, "老王", eveningOf(now, 30));
  const base = {
    space,
    smallBlindChips: 50,
    bigBlindChips: 100,
    buyInBigBlinds: 100,
    ratio: { chips: 10, amount: 100 },
  };
  const start = now - 60 * MINUTE;
  const f1 = plain(
    { ...base, id: "f1", name: "新版记录", start, insurance: RULE_30 },
    "open",
    (t) => {
      t.buyIn(INSURANCE_PLAYER_ID, 0, 1);
      t.buyIn(C_RECORD_ID, 0, 1);
      t.buyIn("p-xiaobai", 1, 1);
      t.buyIn("p-daliu", 2, 1);
      return undefined;
    },
    players,
  );
  const f2 = gameOf({ ...base, id: "f2", name: "新版牌局", start: now - 120 * MINUTE }, "open");
  return {
    f1,
    rows: [
      {
        table: "ledger_events",
        id: "f1-future-event",
        data: {
          id: "f1-future-event",
          organizerId: space,
          gameId: "f1",
          occurredAt: start + 30 * MINUTE,
          type: "future_event",
          playerId: "p-xiaobai",
        },
      },
      {
        table: "insurance_hands",
        id: "f1-future-hand",
        data: {
          id: "f1-future-hand",
          organizerId: space,
          gameId: "f1",
          status: "open",
          step: "future_step",
          players: [],
          pools: [0],
          board: [],
          purchases: [],
          declined: [],
          createdAt: start + 40 * MINUTE,
        },
      },
      { table: "games", id: "f2", data: { ...f2, status: "future" } },
    ],
  };
}
