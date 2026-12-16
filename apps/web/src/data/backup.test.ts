import {
  type BackupData,
  cents,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_RAKE_RULE,
  type Game,
  gameSummary,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  OPTIMAL_PLAN,
  ORGANIZER_PLAYER_ID,
  playerGameViews,
  RAKE_PLAYER_ID,
  RULE_30,
} from "@holdem-knight/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { parseBackup, playerGameViewSchema, serializeBackup, withoutLooseRecords } from "./backup";

const data: BackupData = {
  games: [
    {
      id: "g",
      organizerId: "guest",
      currency: "CNY",
      smallBlindChips: 500,
      bigBlindChips: 1000,
      chipRatio: { chips: 100, amount: cents(100) },
      status: "settled",
      createdAt: 1,
      settledAt: 2,
    },
  ],
  players: [{ id: "p", organizerId: "guest", name: "张三", initials: "zs", createdAt: 1 }],
  ledgerEvents: [
    {
      id: "e1",
      organizerId: "guest",
      gameId: "g",
      occurredAt: 1,
      type: "buy_in",
      playerId: "p",
      chips: 1000,
    },
    {
      id: "e2",
      organizerId: "guest",
      gameId: "g",
      occurredAt: 2,
      type: "reversal",
      reversedEventId: "e1",
    },
  ],
  insuranceRules: [],
  insuranceHands: [],
  gameConfigs: [],
  oddsTables: [],
  chargeRules: [],
};

const edit = (change: (backup: Record<string, unknown>) => void) => {
  const backup = JSON.parse(serializeBackup(data, 1));
  change(backup);
  return JSON.stringify(backup);
};

describe("backup file", () => {
  it("keeps the game clock", () => {
    const game = data.games[0];
    if (!game) throw new Error("expected a game");
    const timer = { elapsedMs: 5, runningSince: 9, runs: [{ from: 1, to: 6 }] };
    const timed = { ...data, games: [{ ...game, timer }] };
    expect(parseBackup(serializeBackup(timed, 1))).toEqual({ ok: true, data: timed });
  });

  it("keeps the table fee, wages and waived charges on games and saved configs", () => {
    const game = data.games[0];
    if (!game) throw new Error("expected a game");
    const tableFee = { amount: cents(10_000), minMinutes: 30 };
    const wage = {
      hourly: cents(2500),
      adjustment: { kind: "time_of_day", fromHour: 22, toHour: 2, hourly: cents(4000) },
    } as const;
    const settings = {
      currency: "CNY",
      smallBlindChips: 1,
      bigBlindChips: 2,
      chipRatio: { chips: 1, amount: cents(100) },
      buyInBigBlinds: 100,
      tableFee,
      wage,
    } as const;
    const charged = {
      ...data,
      games: [
        {
          ...game,
          tableFee,
          wage,
          waivedCharges: [
            { playerId: "p", kind: "table_fee" },
            { playerId: "p", kind: "wage", part: "adjusted" },
          ] as const,
        },
      ],
      gameConfigs: [{ id: "c", organizerId: "guest", name: "周五局", settings, createdAt: 1 }],
    };
    expect(parseBackup(serializeBackup(charged, 1))).toEqual({ ok: true, data: charged });
  });

  it("reads version 2 backups, which have no saved rules", () => {
    const older = edit((backup) => {
      backup.version = 2;
      delete backup.insuranceRules;
    });
    expect(parseBackup(older)).toEqual({ ok: true, data });
  });

  it("reads version 4 backups, which have no saved configs", () => {
    const older = edit((backup) => {
      backup.version = 4;
      delete backup.gameConfigs;
    });
    expect(parseBackup(older)).toEqual({ ok: true, data });
  });

  it("reads version 8 backups, dropping premium caps and the turn switch from rules", () => {
    const rule = { ...RULE_30, coverTurn: false, turnCapPercent: 25 };
    const older = edit((backup) => {
      backup.version = 8;
      delete backup.oddsTables;
      delete backup.chargeRules;
      backup.insuranceRules = [{ id: "r", organizerId: "guest", name: "旧", rule, createdAt: 1 }];
    });
    expect(parseBackup(older)).toEqual({
      ok: true,
      data: {
        ...data,
        insuranceRules: [
          { id: "r", organizerId: "guest", name: "旧", rule: RULE_30, createdAt: 1 },
        ],
      },
    });
  });

  it("round-trips wage segments and the waivers of their rates", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const wage = {
      hourly: cents(2500),
      unitMinutes: 60,
      roundUp: true,
      timeSegments: [
        { fromHour: 22, toHour: 2, hourly: cents(4000) },
        { fromHour: 2, hourly: cents(3000) },
      ],
      afterStartSegments: [{ afterHours: 6, hourly: cents(3500) }],
    } as const;
    const full: BackupData = {
      ...data,
      games: [{ ...game, wage, waivedCharges: [{ playerId: "p", kind: "wage", part: "time-2" }] }],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips a game's plan, the transfers marked as made and all of them being in", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const full: BackupData = {
      ...data,
      games: [
        {
          ...game,
          collectorId: OPTIMAL_PLAN,
          allReceived: true,
          doneTransfers: [{ from: "p", to: ORGANIZER_PLAYER_ID, amount: cents(1250) }],
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips a game that is being settled", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const full: BackupData = { ...data, games: [{ ...game, status: "settling" }] };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips a game's time zone and a wage's rounding", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const wage = { hourly: cents(2500), unitMinutes: 30, rounding: "nearest" } as const;
    const full: BackupData = {
      ...data,
      games: [{ ...game, wage, timeZone: "Asia/Shanghai" }],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips saved table fee and wage configs", () => {
    const saved = { organizerId: "guest", createdAt: 1 };
    const full: BackupData = {
      ...data,
      chargeRules: [
        {
          ...saved,
          id: "f",
          name: "台费配置_11-11",
          kind: "table_fee",
          rule: { amount: cents(5000), minMinutes: 10 },
        },
        {
          ...saved,
          id: "w",
          name: "工资配置_11-11",
          kind: "wage",
          rule: { hourly: cents(2500), unitMinutes: 15, roundUp: true },
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips saved odds tables and cover limits", () => {
    const rule = { ...RULE_30, turnCoverLimit: "stake", riverCoverLimit: 75 } as const;
    const full: BackupData = {
      ...data,
      insuranceRules: [{ id: "r", organizerId: "guest", name: "周五局", rule, createdAt: 1 }],
      oddsTables: [
        {
          id: "t",
          organizerId: "guest",
          name: "赔率表_11-11",
          oddsHundredths: [3000, 1500],
          createdAt: 2,
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips saved game configs", () => {
    const settings = {
      currency: "CNY",
      smallBlindChips: 5,
      bigBlindChips: 10,
      chipRatio: { chips: 1, amount: cents(100) },
      buyInBigBlinds: 100,
      insurance: RULE_30,
    } as const;
    const full: BackupData = {
      ...data,
      gameConfigs: [{ id: "c", organizerId: "guest", name: "周五局", settings, createdAt: 1 }],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("accepts an organizer who plays, with no player record", () => {
    const meta = { organizerId: "guest", gameId: "g", occurredAt: 3 };
    const buyIn: LedgerEvent = {
      ...meta,
      id: "o",
      type: "buy_in",
      playerId: ORGANIZER_PLAYER_ID,
      chips: 1000,
    };
    const full = { ...data, ledgerEvents: [...data.ledgerEvents, buyIn] };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips a game's rake and the rake taken, with no player record", () => {
    const meta = { organizerId: "guest", gameId: "g", occurredAt: 3 };
    const rake: LedgerEvent = {
      ...meta,
      id: "k",
      type: "rake",
      playerId: RAKE_PLAYER_ID,
      chips: 120,
    };
    const undo: LedgerEvent = { ...meta, id: "u", type: "reversal", reversedEventId: "k" };
    const [game] = data.games;
    const full = {
      ...data,
      games: game
        ? [
            {
              ...game,
              rake: DEFAULT_RAKE_RULE,
              rakeInSplit: true as const,
              insuranceInSplit: true as const,
            },
          ]
        : [],
      ledgerEvents: [...data.ledgerEvents, rake, undo],
      gameConfigs: [
        {
          id: "c",
          organizerId: "guest",
          name: "抽水局",
          settings: { ...DEFAULT_GAME_SETTINGS, rake: DEFAULT_RAKE_RULE },
          createdAt: 1,
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("rejects rake of no chips", () => {
    const text = edit((backup) => {
      backup.ledgerEvents = [
        {
          ...{ organizerId: "guest", gameId: "g", occurredAt: 3 },
          id: "k",
          type: "rake",
          playerId: RAKE_PLAYER_ID,
          chips: 0,
        },
      ];
    });
    expect(parseBackup(text)).toEqual({ ok: false, issue: "invalid" });
  });

  it("round-trips insurance rules, purchases and the insurance seat", () => {
    const rule = { ...RULE_30, riverCoverLimit: 50 };
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const meta = { organizerId: "guest", gameId: "g", occurredAt: 3 };
    const events: LedgerEvent[] = [
      { ...meta, id: "s", type: "buy_in", playerId: INSURANCE_PLAYER_ID, chips: 1000 },
      {
        ...meta,
        id: "b",
        type: "insurance_buy",
        playerId: "p",
        chips: 286,
        payoutChips: 1001,
        outs: 8,
        oddsHundredths: 350,
        street: "river",
      },
      {
        ...meta,
        id: "h",
        type: "insurance_settle",
        purchaseId: "b",
        playerId: "p",
        hit: true,
        chips: 1001,
      },
    ];
    const full: BackupData = {
      ...data,
      games: [{ ...game, insurance: rule, insuranceOwner: "p" }],
      ledgerEvents: [...data.ledgerEvents, ...events],
      insuranceRules: [{ id: "r", organizerId: "guest", name: "周五局", rule, createdAt: 1 }],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("upgrades version 1 backups with money blinds", () => {
    const legacy = edit((backup) => {
      backup.version = 1;
      const [game] = backup.games as Record<string, unknown>[];
      if (!game) throw new Error("missing game");
      delete game.smallBlindChips;
      delete game.bigBlindChips;
      game.smallBlind = 500;
      game.bigBlind = 1000;
    });
    expect(parseBackup(legacy)).toEqual({ ok: true, data });
  });

  it("keeps stack events", () => {
    const stack: LedgerEvent = {
      id: "s",
      organizerId: "guest",
      gameId: "g",
      occurredAt: 3,
      type: "stack_set",
      playerId: "p",
      chips: 700,
    };
    const withStack = { ...data, ledgerEvents: [...data.ledgerEvents, stack] };
    expect(parseBackup(serializeBackup(withStack, 1))).toEqual({ ok: true, data: withStack });
  });

  it("keeps a game's buy-in settings", () => {
    const [game] = data.games;
    if (!game) throw new Error("missing game");
    const withBuyIn = {
      ...data,
      games: [
        {
          ...game,
          buyInBigBlinds: 100,
          handChips: 200,
          collectorId: "p",
          imbalanceHandling: "split" as const,
        },
      ],
    };
    expect(parseBackup(serializeBackup(withBuyIn, 1))).toEqual({ ok: true, data: withBuyIn });
  });

  it("parses back to identical data after serializing", () => {
    expect(parseBackup(serializeBackup(data, 1))).toEqual({ ok: true, data });
  });

  it("rejects files that are not JSON or not backups", () => {
    expect(parseBackup("not json")).toEqual({ ok: false, issue: "invalid" });
    expect(parseBackup("{}")).toEqual({ ok: false, issue: "invalid" });
  });

  it("round-trips rake settings, saved rake configs and the pot a rake came from", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const rake = {
      percent: 2.5,
      rounding: "nearest",
      roundTo: { unit: "chips", amount: 5 },
      cap: { unit: "bigBlinds", amount: 2.5 },
    } as const;
    const full: BackupData = {
      ...data,
      games: [{ ...game, rake }],
      ledgerEvents: [
        ...data.ledgerEvents,
        {
          id: "rk",
          organizerId: "guest",
          gameId: game.id,
          occurredAt: 9,
          type: "rake",
          playerId: RAKE_PLAYER_ID,
          chips: 15,
          potChips: 600,
        },
      ],
      chargeRules: [
        {
          id: "r",
          organizerId: "guest",
          name: "抽水配置_11-19",
          createdAt: 1,
          kind: "rake",
          rule: rake,
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips saved basic settings and a rake total typed over", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const full: BackupData = {
      ...data,
      ledgerEvents: [
        ...data.ledgerEvents,
        {
          id: "rk",
          organizerId: "guest",
          gameId: game.id,
          occurredAt: 9,
          type: "rake",
          playerId: RAKE_PLAYER_ID,
          chips: -5,
          typedOver: true,
        },
      ],
      chargeRules: [
        {
          id: "b",
          organizerId: "guest",
          name: "基础设置配置_11-20",
          createdAt: 1,
          kind: "basics",
          rule: {
            currency: "CNY",
            smallBlindChips: 5,
            bigBlindChips: 10,
            chipRatio: { chips: 1, amount: cents(100) },
            buyInBigBlinds: 100,
          },
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("round-trips the configs settings are taken from, and when each was last saved", () => {
    const [game] = data.games;
    if (!game) throw new Error("Missing sample game");
    const wage = { hourly: cents(2500), unitMinutes: 1, rounding: "nearest" } as const;
    const sources = { basics: "b", insurance: "i", tableFee: "f", wage: "w", rake: "r" };
    const saved = { organizerId: "guest", createdAt: 1, updatedAt: 5 };
    const full: BackupData = {
      ...data,
      games: [{ ...game, wage, sources: { wage: "w" } }],
      insuranceRules: [{ ...saved, id: "i", name: "退保费", rule: RULE_30 }],
      oddsTables: [{ ...saved, id: "t", name: "赔率表", oddsHundredths: [3000, 1500] }],
      chargeRules: [
        { ...saved, id: "w", name: "标准工资", kind: "wage", rule: wage, currency: "CNY" },
        {
          ...saved,
          id: "f",
          name: "袋鼠台费",
          kind: "table_fee",
          rule: { amount: cents(1000), minMinutes: 5 },
          currency: "AUD",
        },
      ],
      gameConfigs: [
        {
          ...saved,
          id: "c",
          name: "周五熊猫局",
          settings: { ...DEFAULT_GAME_SETTINGS, wage, sources },
        },
      ],
    };
    expect(parseBackup(serializeBackup(full, 1))).toEqual({ ok: true, data: full });
  });

  it("reads version 14 backups, whose configs name no sources", () => {
    const older = edit((backup) => {
      backup.version = 14;
      backup.gameConfigs = [
        {
          id: "c",
          organizerId: "guest",
          name: "周五局",
          settings: DEFAULT_GAME_SETTINGS,
          createdAt: 1,
        },
      ];
    });
    expect(parseBackup(older)).toEqual({
      ok: true,
      data: {
        ...data,
        gameConfigs: [
          {
            id: "c",
            organizerId: "guest",
            name: "周五局",
            settings: DEFAULT_GAME_SETTINGS,
            createdAt: 1,
          },
        ],
      },
    });
  });

  it("round-trips a hand worked from counts of outs and a hand begun with the board dealt", () => {
    const base = {
      organizerId: "guest",
      gameId: "g",
      players: [
        { playerId: "p", chips: 1000, cover: false, cards: [] },
        { playerId: ORGANIZER_PLAYER_ID, chips: 1000, cover: true, cards: [] },
      ],
      pools: [0],
      declined: [],
      createdAt: 1,
    };
    const hands: BackupData["insuranceHands"] = [
      {
        ...base,
        id: "quick",
        status: "done",
        step: "summary",
        board: [],
        quick: { leaders: { turn: "p" }, winnerIds: ["p"] },
        purchases: [
          {
            id: "b",
            offerKey: "quick:overtake",
            playerId: "p",
            street: "turn",
            outs: [],
            outsCount: 9,
            oddsHundredths: 350,
            premiumChips: 100,
            payoutChips: 350,
            hit: false,
          },
        ],
      },
      {
        ...base,
        id: "entered",
        status: "open",
        step: "buy",
        board: [10, 20, 30, 40],
        enteredBoardCards: 4,
        purchases: [],
      },
    ];
    const backup = { ...data, insuranceHands: hands };
    expect(parseBackup(serializeBackup(backup, 1))).toEqual({ ok: true, data: backup });
  });

  it("reads hands from before the counts of outs and the entered board were kept", () => {
    const hand = {
      id: "h",
      organizerId: "guest",
      gameId: "g",
      status: "done",
      step: "summary",
      players: [],
      pools: [0],
      board: [10, 20, 30],
      purchases: [
        {
          id: "b",
          offerKey: "k",
          playerId: "p",
          street: "turn",
          outs: [1, 2],
          oddsHundredths: 2400,
          premiumChips: 10,
          payoutChips: 240,
          hit: false,
        },
      ],
      declined: [],
      createdAt: 1,
    } as const;
    const older = edit((backup) => {
      backup.insuranceHands = [hand];
    });
    expect(parseBackup(older)).toEqual({ ok: true, data: { ...data, insuranceHands: [hand] } });
  });

  it("keeps a deleted game deleted, with when and what it was", () => {
    const game = data.games[0];
    if (!game) throw new Error("expected a game");
    const deleted = {
      ...data,
      games: [{ ...game, status: "deleted", deleted: { at: 3, from: "settled" } } as const],
    };
    expect(parseBackup(serializeBackup(deleted, 1))).toEqual({ ok: true, data: deleted });
  });

  it("rejects a deleted record that names no status a game can be deleted from", () => {
    const text = edit((backup) => {
      (backup.games as [Record<string, unknown>])[0].deleted = { at: 3, from: "deleted" };
    });
    expect(parseBackup(text)).toEqual({ ok: false, issue: "invalid" });
  });

  it("keeps a player's pauses and resumes, and their reversals", () => {
    const [first] = data.ledgerEvents;
    if (!first || first.type === "reversal") throw new Error("expected a player's event");
    const at = { organizerId: first.organizerId, gameId: first.gameId };
    const paused = {
      ...data,
      ledgerEvents: [
        ...data.ledgerEvents,
        { ...at, id: "pause-1", occurredAt: 50, type: "seat_pause", playerId: first.playerId },
        { ...at, id: "resume-1", occurredAt: 60, type: "seat_resume", playerId: first.playerId },
        { ...at, id: "undo-1", occurredAt: 70, type: "reversal", reversedEventId: "pause-1" },
      ] as const,
    };
    expect(parseBackup(serializeBackup(paused, 1))).toEqual({ ok: true, data: paused });
  });

  it("reads a pause of a player in the backup, and rejects one of a player not in it", () => {
    const [first] = data.ledgerEvents;
    if (!first || first.type === "reversal") throw new Error("expected a player's event");
    const pauseOf = (more: Record<string, unknown>) =>
      edit((backup) => {
        (backup.ledgerEvents as Record<string, unknown>[]).push({
          id: "pause-1",
          organizerId: first.organizerId,
          gameId: first.gameId,
          occurredAt: 50,
          type: "seat_pause",
          playerId: first.playerId,
          ...more,
        });
      });
    expect(parseBackup(pauseOf({})).ok).toBe(true);
    expect(parseBackup(pauseOf({ playerId: "nobody" }))).toEqual({ ok: false, issue: "invalid" });
  });

  it("writes version 17, which an app that knows only version 16 calls newer", () => {
    expect(JSON.parse(serializeBackup(data, 1)).version).toBe(17);
  });

  it("rejects backups from a newer version", () => {
    const text = edit((backup) => {
      backup.version = 18;
    });
    expect(parseBackup(text)).toEqual({ ok: false, issue: "newer-version" });
  });

  it("rejects non-integer chips", () => {
    const text = edit((backup) => {
      (backup.games as [{ smallBlindChips: number }])[0].smallBlindChips = 1.5;
    });
    expect(parseBackup(text)).toEqual({ ok: false, issue: "invalid" });
  });

  it("rejects an event of a player who is not in the backup", () => {
    const missingPlayer = edit((backup) => {
      backup.players = [];
    });
    expect(parseBackup(missingPlayer)).toEqual({ ok: false, issue: "invalid" });
  });
});

/** Records that point at nothing in the file (ADR 0009), as a device that set records aside has. */
describe("loose records in a backup", () => {
  const event = { organizerId: "guest", gameId: "g", occurredAt: 3 } as const;
  const buyIn = (id: string, gameId: string, playerId = "p"): LedgerEvent => ({
    ...event,
    id,
    gameId,
    type: "buy_in",
    playerId,
    chips: 500,
  });
  const reversal = (id: string, reversedEventId: string): LedgerEvent => ({
    ...event,
    id,
    type: "reversal",
    reversedEventId,
  });
  const result = (id: string, purchaseId: string): LedgerEvent => ({
    ...event,
    id,
    type: "insurance_settle",
    purchaseId,
    playerId: "p",
    hit: false,
    chips: 0,
  });
  const hand = (id: string, gameId: string): BackupData["insuranceHands"][number] => ({
    id,
    organizerId: "guest",
    gameId,
    status: "open",
    step: "players",
    players: [],
    pools: [],
    board: [],
    purchases: [],
    declined: [],
    createdAt: 1,
  });
  const withEvents = (...events: LedgerEvent[]): BackupData => ({
    ...data,
    ledgerEvents: [...data.ledgerEvents, ...events],
  });
  /** A file written before loose records were left out of it */
  const oldFile = (books: BackupData) =>
    edit((backup) => {
      Object.assign(backup, books);
    });

  it.each<[string, BackupData, number]>([
    ["an event of a game not in it", withEvents(buyIn("x", "gone")), 1],
    ["a hand of a game not in it", { ...data, insuranceHands: [hand("h", "gone")] }, 1],
    ["a reversal of an event not in it", withEvents(reversal("x", "gone")), 1],
    ["a result of a purchase not in it", withEvents(result("x", "gone")), 1],
    [
      "a result of a purchase not in it, and what undoes that result",
      withEvents(reversal("z", "x"), result("x", "gone")),
      2,
    ],
    [
      "an event whose game and player are both not in it",
      withEvents(buyIn("x", "gone", "nobody")),
      1,
    ],
  ])("leaves out %s, when written and when read", (_, books, leftOut) => {
    expect(parseBackup(oldFile(books))).toEqual({ ok: true, data, leftOut });
    expect(parseBackup(serializeBackup(books, 1))).toEqual({ ok: true, data });
  });

  it("reads a backup with nothing but loose records as empty, and counts them", () => {
    const books = { ...data, games: [] };
    expect(parseBackup(oldFile(books))).toEqual({
      ok: true,
      data: { ...books, ledgerEvents: [] },
      leftOut: 2,
    });
  });

  it("still rejects a kept event of a missing player, whose chips the game would lack", () => {
    const books = withEvents(buyIn("x", "gone"), buyIn("y", "g", "nobody"));
    expect(parseBackup(oldFile(books))).toEqual({ ok: false, issue: "invalid" });
  });

  it("says nothing of loose records where there are none", () => {
    expect(parseBackup(serializeBackup(data, 1))).not.toHaveProperty("leftOut");
  });

  it("keeps every record that points at something kept, in order, and no other", () => {
    const ids = fc.constantFrom("a", "b", "c", "d", "e", "gone");
    const games = fc.constantFrom("g", "gone");
    const any = fc.oneof(
      games.map((gameId) => (id: string) => buyIn(id, gameId)),
      ids.map((target) => (id: string) => reversal(id, target)),
      ids.map((target) => (id: string) => result(id, target)),
    );
    fc.assert(
      fc.property(fc.array(any, { maxLength: 5 }), (made) => {
        const events = made.map((make, index) => make("abcde"[index] as string));
        const books = { ...data, ledgerEvents: events };
        const { data: kept, leftOut } = withoutLooseRecords(books);

        const keptIds = new Set(kept.ledgerEvents.map(({ id }) => id));
        const holds = (e: LedgerEvent) =>
          e.gameId === "g" &&
          (e.type !== "reversal" || keptIds.has(e.reversedEventId)) &&
          (e.type !== "insurance_settle" || keptIds.has(e.purchaseId));
        expect(kept.ledgerEvents).toEqual(events.filter(({ id }) => keptIds.has(id)));
        expect(kept.ledgerEvents.every(holds)).toBe(true);
        expect(events.filter((e) => !keptIds.has(e.id)).some(holds)).toBe(false);
        expect(leftOut).toBe(events.length - kept.ledgerEvents.length);
      }),
    );
  });
});

describe("a player's copy of a game", () => {
  const MIN = 60_000;
  const game: Game = {
    id: "g",
    organizerId: "me",
    currency: "CNY",
    smallBlindChips: 5,
    bigBlindChips: 10,
    chipRatio: { chips: 1, amount: cents(100) },
    handChips: 1000,
    status: "settled",
    createdAt: 0,
    settledAt: 120 * MIN,
    timer: { elapsedMs: 120 * MIN, runs: [{ from: 0, to: 120 * MIN }] },
    wage: { hourly: cents(2500), unitMinutes: 15, rounding: "up" },
    tableFee: { amount: cents(5000), minMinutes: 30 },
    insurance: RULE_30,
    insuranceOwner: "a",
    waivedCharges: [{ playerId: "a", kind: "table_fee" }],
  };
  const meta = (id: string, minute: number) => ({
    id,
    organizerId: "me",
    gameId: "g",
    occurredAt: minute * MIN,
  });
  const events: LedgerEvent[] = [
    { ...meta("e1", 0), type: "buy_in", playerId: "a", chips: 1000 },
    { ...meta("e2", 0), type: "buy_in", playerId: "b", chips: 1000 },
    { ...meta("e3", 0), type: "buy_in", playerId: INSURANCE_PLAYER_ID, chips: 1000 },
    { ...meta("e4", 10), type: "rebuy", playerId: "a", chips: 1000 },
    { ...meta("e5", 60), type: "cash_out", playerId: "b", chips: 500 },
    { ...meta("e6", 90), type: "cash_out", playerId: "a", chips: 2300 },
    { ...meta("e7", 90), type: "cash_out", playerId: INSURANCE_PLAYER_ID, chips: 1200 },
  ];
  const clock = { now: 120 * MIN, minuteOfDay: () => 0 };
  const [copy] = playerGameViews(
    game,
    gameSummary(game, events, { clock, day: "2026-11-29" }),
    { events, clock },
    new Map([["a", "阿安"]]),
  );
  if (!copy) throw new Error("No copy of A");

  it("takes a copy with its record, charges and insurance, and one written before it had them", () => {
    expect(copy.record).toHaveLength(3);
    expect(copy.charges?.some((c) => c.waived)).toBe(true);
    expect(copy.insurance).toBeDefined();
    expect(playerGameViewSchema.parse(copy)).toEqual(copy);
    const { record: _, chargeStatus: __, charges: ___, insurance: ____, ...old } = copy;
    expect(playerGameViewSchema.parse(old)).toEqual(old);
    const marked = { ...old, linesLeftOut: true as const };
    expect(playerGameViewSchema.parse(marked)).toEqual(marked);
    expect(playerGameViewSchema.safeParse({ ...old, linesLeftOut: false }).success).toBe(false);
  });

  it("takes a copy with the table's figures, and one written before it had them", () => {
    // The insurance seat's 1,000 is no person's; it counts in the difference all the same
    expect(copy).toMatchObject({ tableBoughtChips: 3000, differenceChips: 0 });
    expect(playerGameViewSchema.parse(copy)).toEqual(copy);
    const { tableBoughtChips: _, differenceChips: __, ...older } = copy;
    const parsed = playerGameViewSchema.parse(older);
    expect(parsed).toEqual(older);
    expect(parsed).not.toHaveProperty("tableBoughtChips");
    expect(parsed).not.toHaveProperty("differenceChips");
    // A difference may be either way; chips are whole and the table's Buy-in never below none
    expect(playerGameViewSchema.parse({ ...copy, differenceChips: -30 }).differenceChips).toBe(-30);
    expect(playerGameViewSchema.safeParse({ ...copy, differenceChips: 1.5 }).success).toBe(false);
    expect(playerGameViewSchema.safeParse({ ...copy, tableBoughtChips: -1 }).success).toBe(false);
    expect(playerGameViewSchema.safeParse({ ...copy, tableBoughtChips: "3000" }).success).toBe(
      false,
    );
  });

  it("keeps whose an entry is out of what is written, and refuses the host's rake", () => {
    const [entry] = copy.record ?? [];
    if (!entry) throw new Error("No entry");
    const parsed = playerGameViewSchema.parse({
      ...copy,
      record: [{ ...entry, playerId: "b" }],
      charges: [{ ...copy.charges?.[0], playerId: "b" }],
    });
    expect(parsed.record).toEqual([entry]);
    expect(parsed.charges).toEqual([copy.charges?.[0]]);
    const raked = { ...copy, record: [{ ...entry, kind: "rake" }] };
    expect(playerGameViewSchema.safeParse(raked).success).toBe(false);
  });
});
