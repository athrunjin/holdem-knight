/** A player's pauses in the game record, and what they leave alone in the ledger (ADR 0062). */
import { describe, expect, it } from "vitest";

import { buy, leave, MIN, pause, resume, undo } from "../charges/test-events";
import type { LedgerEvent } from "../domain";
import { adjustHands, gameRecord, soleBuyIn, summarizeByPlayer } from "./ledger";

const kinds = (events: LedgerEvent[]) =>
  gameRecord(events).map(({ kind, playerId, chips, occurredAt }) => ({
    kind,
    playerId,
    chips,
    at: occurredAt / MIN,
  }));
const line = (kind: string, at: number, playerId = "a") => ({ kind, playerId, chips: 0, at });
const sat = { kind: "buy_in", playerId: "a", chips: 100, at: 0 };

describe("gameRecord with pauses", () => {
  it("writes a pause and a resume with no chips, under the events' own IDs", () => {
    const paused = pause("a", 30);
    const resumed = resume("a", 50);
    const record = gameRecord([buy("a", 0), paused, resumed]);
    expect(record.slice(1)).toEqual([
      { id: paused.id, kind: "pause", playerId: "a", chips: 0, occurredAt: 30 * MIN },
      { id: resumed.id, kind: "resume", playerId: "a", chips: 0, occurredAt: 50 * MIN },
    ]);
  });

  it("names the undoing of a pause or a resume after what it undid", () => {
    const paused = pause("a", 30);
    const resumed = resume("a", 50);
    expect(kinds([buy("a", 0), paused, resumed, undo(resumed, 60), undo(paused, 70)])).toEqual([
      sat,
      line("pause", 30),
      line("resume", 50),
      line("resume_undo", 60),
      line("pause_undo", 70),
    ]);
  });

  it("leaves out a pause or resume that did nothing when written, and its undoing", () => {
    const doubled = pause("a", 40);
    expect(
      kinds([
        pause("a", 0),
        buy("a", 0),
        resume("a", 10),
        resume("a", 20),
        pause("a", 30),
        doubled,
        undo(doubled, 45),
        leave("a", 60, 100),
        pause("a", 70),
      ]).map(({ kind, at }) => `${kind}@${at}`),
    ).toEqual(["buy_in@0", "pause@0", "resume@10", "pause@30", "cash_out@60"]);
  });

  it("leaves out a second reversal of the same pause", () => {
    const paused = pause("a", 30);
    expect(kinds([buy("a", 0), paused, undo(paused, 40), undo(paused, 41)])).toEqual([
      sat,
      line("pause", 30),
      line("pause_undo", 40),
    ]);
  });

  it("writes both lines of a zero-length pause", () => {
    expect(kinds([buy("a", 0), pause("a", 30), resume("a", 30)])).toEqual([
      sat,
      line("pause", 30),
      line("resume", 30),
    ]);
  });

  it("leaves out the seats' and the organizer's pauses", () => {
    expect(kinds([buy("organizer", 0), pause("organizer", 10)]).map((e) => e.kind)).toEqual([
      "buy_in",
    ]);
  });
});

describe("what pauses leave alone", () => {
  it("changes no stack, Buy-in or result", () => {
    const events = [buy("a", 0, 300), buy("b", 0, 200), leave("b", 40, 250)];
    const paused = pause("a", 10);
    const withPauses = [
      ...events.slice(0, 2),
      paused,
      resume("a", 20),
      undo(paused, 30),
      pause("a", 35),
      events[2] as LedgerEvent,
    ];
    expect(summarizeByPlayer(withPauses)).toEqual(summarizeByPlayer(events));
  });

  it("does not keep a paused player from being removed as a mistake", () => {
    const first = buy("a", 0);
    expect(soleBuyIn([first, pause("a", 10), resume("a", 20)], "a")).toBe(first);
  });

  it("does not change a change of Buy-ins", () => {
    const events = [buy("a", 0, 1000), buy("a", 10, 1000)];
    const paused = [...events, pause("a", 20)];
    expect(adjustHands(paused, "a", 1000, { by: -1 })).toEqual(
      adjustHands(events, "a", 1000, { by: -1 }),
    );
  });
});
