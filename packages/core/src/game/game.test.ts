import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type Game, type GameSettings, OPTIMAL_PLAN } from "../domain";
import { cents } from "../money";
import {
  chooseCollector,
  chooseImbalanceHandling,
  createGame,
  DEFAULT_GAME_SETTINGS,
  deleteGame,
  type GameSettingsForm,
  gameStage,
  handChipsFor,
  markReceived,
  parseGameSettings,
  resumeGame,
  reviseGame,
  settleGame,
  startSettling,
  toGameSettingsForm,
  updateGameSettings,
  upgradeLegacyGame,
} from "./game";

const form: GameSettingsForm = {
  currency: "CNY",
  smallBlindChips: "5",
  bigBlindChips: "10",
  ratioChips: "1,000",
  ratioAmount: "10",
  buyInBigBlinds: "100",
};

const meta = { id: "g1", organizerId: "me", createdAt: 1 };

describe("parseGameSettings", () => {
  it("converts form strings to integers", () => {
    expect(parseGameSettings(form)).toEqual({
      ok: true,
      settings: {
        currency: "CNY",
        smallBlindChips: 5,
        bigBlindChips: 10,
        chipRatio: { chips: 1000, amount: cents(1000) },
        buyInBigBlinds: 100,
      },
    });
  });

  it("reports every field that is unparseable or not positive", () => {
    const result = parseGameSettings({
      ...form,
      smallBlindChips: "abc",
      bigBlindChips: "0",
      ratioChips: "1.5",
      ratioAmount: "-1",
      buyInBigBlinds: "0",
    });
    expect(result).toEqual({
      ok: false,
      issues: {
        smallBlindChips: "invalid",
        bigBlindChips: "not-positive",
        ratioChips: "invalid",
        ratioAmount: "not-positive",
        buyInBigBlinds: "not-positive",
      },
    });
  });

  it("requires the big blind to be at least the small blind", () => {
    expect(parseGameSettings({ ...form, smallBlindChips: "11", bigBlindChips: "10" })).toEqual({
      ok: false,
      issues: { bigBlindChips: "below-small-blind" },
    });
    expect(parseGameSettings({ ...form, smallBlindChips: "10", bigBlindChips: "10" }).ok).toBe(
      true,
    );
  });

  it("treats chip counts beyond the safe integer range as invalid", () => {
    expect(parseGameSettings({ ...form, ratioChips: "99999999999999999" })).toEqual({
      ok: false,
      issues: { ratioChips: "invalid" },
    });
  });

  it("requires whole chip blinds", () => {
    expect(parseGameSettings({ ...form, smallBlindChips: "0.5" })).toEqual({
      ok: false,
      issues: { smallBlindChips: "invalid" },
    });
  });

  it("rejects a hand too large to count exactly", () => {
    const huge = { ...form, bigBlindChips: "9007199254740991", buyInBigBlinds: "2" };
    expect(parseGameSettings(huge)).toEqual({ ok: false, issues: { buyInBigBlinds: "invalid" } });
  });

  it("keeps any valid settings unchanged through a form round trip", () => {
    const settings = fc
      .record({
        currency: fc.constantFrom("AUD" as const, "CNY" as const),
        smallBlindChips: fc.integer({ min: 1, max: 100_000 }),
        extra: fc.integer({ min: 0, max: 100_000 }),
        chips: fc.integer({ min: 1, max: 1_000_000 }),
        amount: fc.integer({ min: 1, max: 100_000 }).map(cents),
        buyInBigBlinds: fc.integer({ min: 1, max: 1_000 }),
      })
      .map(
        ({ currency, smallBlindChips, extra, chips, amount, buyInBigBlinds }): GameSettings => ({
          currency,
          smallBlindChips,
          bigBlindChips: smallBlindChips + extra,
          chipRatio: { chips, amount },
          buyInBigBlinds,
        }),
      );
    fc.assert(
      fc.property(settings, (value) => {
        expect(parseGameSettings(toGameSettingsForm(value))).toEqual({ ok: true, settings: value });
      }),
    );
  });
});

describe("DEFAULT_GAME_SETTINGS", () => {
  it("defaults to CNY, 1 chip = 1 yuan and 100 big blinds per buy-in", () => {
    expect(DEFAULT_GAME_SETTINGS).toMatchObject({
      currency: "CNY",
      chipRatio: { chips: 1, amount: cents(100) },
      buyInBigBlinds: 100,
    });
  });
});

describe("toGameSettingsForm", () => {
  it("uses the default for older games with no buy-in setting", () => {
    const { buyInBigBlinds: _, ...old } = DEFAULT_GAME_SETTINGS;
    expect(toGameSettingsForm(old).buyInBigBlinds).toBe("100");
  });
});

describe("handChipsFor", () => {
  it("multiplies the big blind", () => {
    expect(handChipsFor({ bigBlindChips: 200, buyInBigBlinds: 100 })).toBe(20_000);
  });
});

describe("createGame", () => {
  it("starts open with chips per hand fixed", () => {
    expect(createGame(meta, DEFAULT_GAME_SETTINGS)).toEqual({
      ...meta,
      ...DEFAULT_GAME_SETTINGS,
      handChips: 200,
      status: "open",
    });
  });
});

describe("upgradeLegacyGame", () => {
  const legacy = {
    ...meta,
    currency: "AUD" as const,
    smallBlind: cents(150),
    bigBlind: cents(300),
    chipRatio: { chips: 100, amount: cents(100) },
    status: "open" as const,
  };

  it("converts money blinds to chips at the game's ratio", () => {
    expect(upgradeLegacyGame(legacy)).toEqual({
      ...meta,
      currency: "AUD",
      smallBlindChips: 150,
      bigBlindChips: 300,
      chipRatio: legacy.chipRatio,
      status: "open",
    });
  });

  it("rounds to whole chips and keeps blinds at 1 or more", () => {
    const coarse = { ...legacy, chipRatio: { chips: 1, amount: cents(1000) } };
    expect(upgradeLegacyGame(coarse)).toMatchObject({ smallBlindChips: 1, bigBlindChips: 1 });
  });
});

describe("chooseCollector", () => {
  const game = createGame(meta, DEFAULT_GAME_SETTINGS);

  it("saves a collector, and the optimal plan as a choice of its own", () => {
    const chosen = chooseCollector(game, "p1");
    expect(chosen.collectorId).toBe("p1");
    expect(chooseCollector(chosen, undefined)).toEqual({ ...game, collectorId: OPTIMAL_PLAN });
  });
});

describe("chooseImbalanceHandling", () => {
  it("saves the choice on the game", () => {
    const game = createGame(meta, DEFAULT_GAME_SETTINGS);
    expect(chooseImbalanceHandling(game, "split").imbalanceHandling).toBe("split");
  });
});

describe("the stages of a game", () => {
  const game = createGame(meta, DEFAULT_GAME_SETTINGS);
  const settling = startSettling(game);
  const transfer = { from: "a", to: "b", amount: cents(100) };

  it("goes from the table to settling, and back to the table", () => {
    expect(settling).toEqual({ ...game, status: "settling" });
    expect(resumeGame(settling)).toEqual(game);
  });

  it("leaves a game alone that is not settling when the table resumes", () => {
    const settled = settleGame(settling, 2);
    expect(resumeGame(game)).toBe(game);
    expect(resumeGame(settled)).toBe(settled);
  });

  it("records the time on confirming and takes it away on revising", () => {
    const settled = settleGame(settling, 2);
    expect(settled).toEqual({ ...game, status: "settled", settledAt: 2 });
    expect(reviseGame(settled)).toEqual(settling);
  });

  it("stops a running clock at settlement and leaves it paused on revising", () => {
    const settled = settleGame({ ...settling, timer: { elapsedMs: 10, runningSince: 2 } }, 7);
    expect(settled.timer).toEqual({ elapsedMs: 15 });
    expect(reviseGame(settled).timer).toEqual({ elapsedMs: 15 });
  });

  it("drops the marks on transfers and the game being complete when the results are revised", () => {
    const marked = { ...settleGame(settling, 2), doneTransfers: [transfer] };
    expect(reviseGame(markReceived(marked, true))).toEqual(settling);
  });

  it("starts settling without marks left from before", () => {
    expect(startSettling({ ...game, doneTransfers: [transfer] })).toEqual(settling);
  });

  it("is complete only while a settled game has every transfer in", () => {
    const settled = settleGame(settling, 2);
    const complete = markReceived(settled, true);
    expect(complete).toEqual({ ...settled, allReceived: true });
    expect(markReceived(complete, false)).toEqual(settled);
    expect(markReceived(settled, false)).toEqual(settled);
    expect(markReceived(settling, true)).toEqual(settling);
  });

  it("names the stage: pending once settled, complete once everything is in", () => {
    const settled = settleGame(settling, 2);
    // Only a game not deleted has a stage
    const stageOf = ({ status, allReceived }: Game) =>
      status === "deleted" ? undefined : gameStage({ status, allReceived });
    expect(stageOf(game)).toBe("open");
    expect(stageOf(settling)).toBe("settling");
    expect(stageOf(settled)).toBe("pending");
    expect(stageOf(markReceived(settled, true))).toBe("complete");
  });
});

describe("deleteGame", () => {
  const game = createGame(meta, DEFAULT_GAME_SETTINGS);
  const settling = startSettling(game);
  const settled: Game = {
    ...settleGame(settling, 2),
    allReceived: true,
    doneTransfers: [{ from: "a", to: "b", amount: cents(100), doneAt: 3 }],
    badTransfers: [{ from: "c", to: "me", amount: cents(50), badAt: 4 }],
    insurance: { oddsHundredths: [200], tieOuts: "exclude", refundPremium: false },
    tableFee: { amount: cents(5000), minMinutes: 0 },
    timeZone: "Asia/Shanghai",
  };

  it("marks a game of every status deleted, with when and what it was", () => {
    for (const before of [game, settling, settled]) {
      expect(deleteGame(before, 9)).toEqual({
        ...before,
        status: "deleted",
        deleted: { at: 9, from: before.status },
      });
    }
  });

  it("keeps the settlement time, the marks and the options of a settled game", () => {
    const deleted = deleteGame(settled, 9);
    expect(deleted.settledAt).toBe(2);
    expect(deleted.allReceived).toBe(true);
    expect(deleted.doneTransfers).toEqual(settled.doneTransfers);
    expect(deleted.badTransfers).toEqual(settled.badTransfers);
    expect(deleted.insurance).toEqual(settled.insurance);
    expect(deleted.tableFee).toEqual(settled.tableFee);
  });

  it("stops a running clock, as at settlement, and leaves a paused one", () => {
    const running = { ...game, timer: { elapsedMs: 10, runningSince: 2, runs: [] } };
    expect(deleteGame(running, 7).timer).toEqual({
      elapsedMs: 15,
      runs: [{ from: 2, to: 7 }],
    });
    const paused = { ...game, timer: { elapsedMs: 10 } };
    expect(deleteGame(paused, 7).timer).toEqual({ elapsedMs: 10 });
    expect(deleteGame(game, 7)).not.toHaveProperty("timer");
  });

  it("leaves a deleted game as it is", () => {
    const deleted = deleteGame(settling, 5);
    expect(deleteGame(deleted, 9)).toBe(deleted);
  });

  it("changes nothing but the status and the record of it", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(game, settling, settled),
        fc.integer({ min: 0, max: 2 ** 40 }),
        (before, now) => {
          const { status, deleted, ...rest } = deleteGame(before, now);
          const { status: _, ...kept } = before;
          expect(rest).toEqual(kept);
          expect(status).toBe("deleted");
          expect(deleted).toEqual({ at: now, from: before.status });
        },
      ),
    );
  });
});

describe("updateGameSettings", () => {
  const game = createGame(meta, DEFAULT_GAME_SETTINGS);
  const next: GameSettings = {
    currency: "CNY",
    smallBlindChips: 500,
    bigBlindChips: 1000,
    chipRatio: { chips: 10, amount: cents(100) },
    buyInBigBlinds: 50,
  };

  it("can change every setting when the ledger has no events", () => {
    expect(updateGameSettings(game, next, { hasLedgerEvents: false })).toEqual({
      ...game,
      ...next,
      handChips: 50_000,
    });
  });

  it("keeps the currency, ratio, Buy-in and blinds once the ledger has events", () => {
    expect(updateGameSettings(game, next, { hasLedgerEvents: true })).toEqual(game);
  });

  it("replaces the saved configs the settings were taken from", () => {
    const from = createGame(meta, { ...DEFAULT_GAME_SETTINGS, sources: { wage: "w1" } });
    expect(from.sources).toEqual({ wage: "w1" });
    const renamed = { ...next, sources: { basics: "b1", rake: "r1" } };
    expect(updateGameSettings(from, renamed, { hasLedgerEvents: false }).sources).toEqual({
      basics: "b1",
      rake: "r1",
    });
    expect("sources" in updateGameSettings(from, next, { hasLedgerEvents: false })).toBe(false);
  });

  it("names no basic settings config once the ledger keeps settings the config would change", () => {
    const renamed = { ...next, sources: { basics: "b1", rake: "r1" } };
    expect(updateGameSettings(game, renamed, { hasLedgerEvents: true }).sources).toEqual({
      rake: "r1",
    });
    // With the blinds changed too: they are locked like the rest
    const blinds = { ...DEFAULT_GAME_SETTINGS, bigBlindChips: 4, sources: { basics: "b1" } };
    expect("sources" in updateGameSettings(game, blinds, { hasLedgerEvents: true })).toBe(false);
    const same = { ...DEFAULT_GAME_SETTINGS, sources: { basics: "b1" } };
    expect(updateGameSettings(game, same, { hasLedgerEvents: true }).sources).toEqual({
      basics: "b1",
    });
  });

  it("turns the table fee and wages on and off at any time", () => {
    const tableFee = { amount: cents(10_000), minMinutes: 30 };
    const wage = { hourly: cents(2500) };
    const charged = updateGameSettings(
      game,
      { ...next, tableFee, wage },
      { hasLedgerEvents: true },
    );
    expect(charged).toMatchObject({ tableFee, wage });
    const cleared = updateGameSettings(charged, next, { hasLedgerEvents: true });
    expect(cleared).not.toHaveProperty("tableFee");
    expect(cleared).not.toHaveProperty("wage");
  });

  it("keeps insurance and rake on once they have taken anything in, with any new rule", () => {
    const rake = { percent: 5 } as NonNullable<GameSettings["rake"]>;
    const insurance = { odds: [] } as unknown as NonNullable<GameSettings["insurance"]>;
    const used = { hasLedgerEvents: true, insuranceUsed: true, rakeUsed: true };
    const on = updateGameSettings(
      game,
      { ...next, rake, insurance, sources: { rake: "r1", insurance: "i1" } },
      { hasLedgerEvents: true },
    );
    // Turned off in the settings, they stay as the game has them
    const kept = updateGameSettings(on, next, used);
    expect(kept).toMatchObject({ rake, insurance, sources: { rake: "r1", insurance: "i1" } });
    // A new rule is taken
    const changed = { ...rake, percent: 3 };
    expect(updateGameSettings(on, { ...next, rake: changed, insurance }, used).rake).toEqual(
      changed,
    );
    // Unused, they turn off
    const off = updateGameSettings(on, next, { hasLedgerEvents: true });
    expect(off).not.toHaveProperty("rake");
    expect(off).not.toHaveProperty("insurance");
  });
});
