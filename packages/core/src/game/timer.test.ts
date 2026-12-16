import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { pauseTimer, timerElapsedMs, timerRuns, toggleTimer } from "./timer";

describe("toggleTimer", () => {
  it("starts from zero the first time", () => {
    expect(toggleTimer(undefined, 100)).toEqual({ elapsedMs: 0, runningSince: 100, runs: [] });
  });

  it("records each run on pausing", () => {
    let timer = toggleTimer(undefined, 100);
    timer = toggleTimer(timer, 130);
    timer = toggleTimer(timer, 200);
    timer = toggleTimer(timer, 250);
    expect(timer).toEqual({
      elapsedMs: 80,
      runs: [
        { from: 100, to: 130 },
        { from: 200, to: 250 },
      ],
    });
  });

  it("pauses a running timer and keeps the time so far", () => {
    expect(toggleTimer({ elapsedMs: 50, runningSince: 100 }, 130)).toEqual({ elapsedMs: 80 });
  });

  it("resumes a paused timer without counting the pause", () => {
    const resumed = toggleTimer({ elapsedMs: 80 }, 1_000);
    expect(timerElapsedMs(resumed, 1_010)).toBe(90);
  });
});

describe("a clock used on a device whose time is behind", () => {
  // Paused at 60 on one device, resumed on another that reads 55
  const resumed = toggleTimer({ elapsedMs: 60, runs: [{ from: 0, to: 60 }] }, 55);

  it("goes on from the last pause, so nothing is counted twice", () => {
    expect(resumed).toEqual({ elapsedMs: 60, runningSince: 60, runs: [{ from: 0, to: 60 }] });
    expect(timerElapsedMs(resumed, 58)).toBe(60);
    expect(pauseTimer(resumed, 90)).toEqual({
      elapsedMs: 90,
      runs: [
        { from: 0, to: 60 },
        { from: 60, to: 90 },
      ],
    });
  });

  it("counts nothing when paused again before its time passes the last pause", () => {
    const paused = pauseTimer(resumed, 58);
    expect(paused.elapsedMs).toBe(60);
    expect(toggleTimer(paused, 59).runningSince).toBe(60);
  });

  it("property: never shows more time than went by from the first start to the latest time", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(1_000), { minLength: 1 }), (times) => {
        let timer = toggleTimer(undefined, times[0] ?? 0);
        for (const at of times.slice(1)) timer = toggleTimer(timer, at);
        const latest = Math.max(...times);
        expect(timerElapsedMs(timer, latest)).toBeLessThanOrEqual(latest - (times[0] ?? 0));
        // The clock and the runs charges go by agree
        const runs = timerRuns(timer, latest) ?? [];
        expect(runs.reduce((all, { from, to }) => all + to - from, 0)).toBe(
          timerElapsedMs(timer, latest),
        );
      }),
    );
  });
});

describe("timerElapsedMs", () => {
  it("does not move while paused", () => {
    expect(timerElapsedMs({ elapsedMs: 80 }, 9_999)).toBe(80);
  });

  it("does not go back if the device clock does", () => {
    expect(timerElapsedMs({ elapsedMs: 80, runningSince: 100 }, 50)).toBe(80);
  });

  it("adds up every run, however the pauses fall", () => {
    const run = fc.record({ gap: fc.nat(1_000_000), length: fc.nat(1_000_000) });
    fc.assert(
      fc.property(fc.array(run), (runs) => {
        let now = 0;
        let timer = toggleTimer(undefined, now);
        timer = pauseTimer(timer, now);
        for (const { gap, length } of runs) {
          now += gap;
          timer = toggleTimer(timer, now);
          now += length;
          timer = toggleTimer(timer, now);
        }
        const total = runs.reduce((sum, { length }) => sum + length, 0);
        expect(timerElapsedMs(timer, now + 5)).toBe(total);
      }),
    );
  });
});

describe("timerRuns", () => {
  it("has none before the clock starts", () => {
    expect(timerRuns(undefined, 50)).toEqual([]);
  });

  it("ends a run still going at now", () => {
    const timer = { elapsedMs: 30, runningSince: 200, runs: [{ from: 100, to: 130 }] };
    expect(timerRuns(timer, 260)).toEqual([
      { from: 100, to: 130 },
      { from: 200, to: 260 },
    ]);
  });

  it("starts no run before the ones before it ended, where they were kept overlapping", () => {
    const overlapping = [
      { from: 0, to: 60 },
      { from: 55, to: 90 },
      { from: 70, to: 80 },
    ];
    expect(timerRuns({ elapsedMs: 105, runs: overlapping }, 200)).toEqual([
      { from: 0, to: 60 },
      { from: 60, to: 90 },
      { from: 90, to: 90 },
    ]);
    expect(timerRuns({ elapsedMs: 95, runningSince: 85, runs: overlapping }, 88)).toEqual([
      { from: 0, to: 60 },
      { from: 60, to: 90 },
      { from: 90, to: 90 },
      { from: 90, to: 90 },
    ]);
  });

  it("does not know the runs of an older clock", () => {
    expect(timerRuns({ elapsedMs: 80, runningSince: 100 }, 200)).toBeUndefined();
    expect(pauseTimer({ elapsedMs: 80, runningSince: 100 }, 200)).toEqual({ elapsedMs: 180 });
  });
});
