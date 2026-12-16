/** Each player's time at the table, read from the ledger's timestamps (ADR 0001). */
import type { ChipEvent, LedgerEvent, TimerRun, Timestamp } from "../domain";
import { INSURANCE_PLAYER_ID, ORGANIZER_PLAYER_ID, RAKE_PLAYER_ID } from "../domain";

/** One stretch at the table. `to` is missing while the player is still seated. */
export interface SeatSession {
  readonly from: Timestamp;
  readonly to?: Timestamp;
}

/** What one timestamp's events did to a player's seat. */
interface SeatChange {
  readonly playerId: string;
  readonly wasSeated: boolean;
  readonly seated: boolean;
  /** Every record of the player is reversed: they were added by mistake. */
  readonly removed: boolean;
}

/** The events written at one timestamp, as indexes into the ledger, and what they did to seats. */
interface SeatGroup {
  readonly occurredAt: Timestamp;
  readonly start: number;
  readonly end: number;
  readonly changes: readonly SeatChange[];
}

/**
 * Replays the buy-ins, rebuys and cash-outs, and their reversals, one timestamp at a time. Events
 * with the same timestamp were written together and count as one change, as in the stacks. A
 * reversal ordered before its event (written on a device whose time is behind) takes it back as it
 * comes, as the stacks do, so the event changes no seat.
 */
function seatGroups(events: readonly LedgerEvent[]): SeatGroup[] {
  const byId = new Map(events.map((e) => [e.id, e]));
  const active = new Map<string, ChipEvent[]>();
  const seatedNow = (playerId: string) => {
    const last = active.get(playerId)?.at(-1);
    return last !== undefined && last.type !== "cash_out";
  };
  const groups: SeatGroup[] = [];
  const reversed = new Set<string>();

  let index = 0;
  while (index < events.length) {
    const start = index;
    const occurredAt = events[index]?.occurredAt ?? 0;
    const before = new Map<string, boolean>();
    const touch = (playerId: string) => {
      if (!before.has(playerId)) before.set(playerId, seatedNow(playerId));
      return active.get(playerId) ?? [];
    };

    for (; events[index]?.occurredAt === occurredAt; index++) {
      const event = events[index];
      if (!event) break;
      const target = event.type === "reversal" ? byId.get(event.reversedEventId) : event;
      if (target?.type !== "buy_in" && target?.type !== "rebuy" && target?.type !== "cash_out") {
        continue;
      }
      const records = touch(target.playerId);
      if (event.type === "reversal") {
        reversed.add(target.id);
        active.set(
          target.playerId,
          records.filter((e) => e.id !== target.id),
        );
      } else if (!reversed.has(target.id)) {
        active.set(target.playerId, [...records, target]);
      }
    }

    const changes = [...before].map(([playerId, wasSeated]) => ({
      playerId,
      wasSeated,
      seated: seatedNow(playerId),
      removed: (active.get(playerId) ?? []).length === 0,
    }));
    groups.push({ occurredAt, start, end: index, changes });
  }
  return groups;
}

/**
 * Each player's sessions, oldest first. A buy-in sits a player down, a cash-out ends the session, and
 * reversing that cash-out (返回) starts a new one. Hand changes leave the sessions alone. A player
 * whose every record is reversed was added by mistake, so their sessions are dropped.
 *
 * Events with the same timestamp were written together and count as one change, as in the stacks.
 */
export function seatSessions(events: readonly LedgerEvent[]): Map<string, SeatSession[]> {
  const sessions = new Map<string, SeatSession[]>();
  for (const { occurredAt, changes } of seatGroups(events)) {
    for (const { playerId, wasSeated, seated, removed } of changes) {
      if (removed) {
        sessions.delete(playerId);
        continue;
      }
      if (seated === wasSeated) continue;
      const list = sessions.get(playerId) ?? [];
      const last = list.at(-1);
      if (seated) list.push({ from: occurredAt });
      else if (last) list[list.length - 1] = { from: last.from, to: occurredAt };
      sessions.set(playerId, list);
    }
  }
  return sessions;
}

/** The insurance and rake seats and the organizer are never paused. */
function canPause(playerId: string) {
  return (
    playerId !== INSURANCE_PLAYER_ID &&
    playerId !== RAKE_PLAYER_ID &&
    playerId !== ORGANIZER_PLAYER_ID
  );
}

/**
 * Each player's paused spans, oldest first: stretches while seated when their time did not run
 * (ADR 0062). `to` is missing while the pause is still in effect.
 *
 * Pauses and resumes that are reversed are left out first, wherever the reversal stands, so undoing
 * one counts as never having written it. The rest replay in ledger order with the seat changes: at
 * each timestamp the seat changes first, then pauses and resumes in ledger order. A pause while
 * already paused or not seated does nothing, and so does a resume while not paused. A pause ends
 * when the player stops being seated, by a cash-out or by every record being taken back, and
 * sitting down again starts unpaused. A pause and a resume at one timestamp make a zero-length
 * span. The seats and the organizer are never paused.
 */
export function pausedSpans(events: readonly LedgerEvent[]): Map<string, SeatSession[]> {
  const reversed = new Set(
    events.flatMap((e) => (e.type === "reversal" ? [e.reversedEventId] : [])),
  );
  const spans = new Map<string, SeatSession[]>();
  const seated = new Set<string>();
  const open = (playerId: string) => {
    const last = spans.get(playerId)?.at(-1);
    return last !== undefined && last.to === undefined ? last : undefined;
  };
  const end = (playerId: string, at: Timestamp) => {
    const list = spans.get(playerId);
    const last = open(playerId);
    if (list && last) list[list.length - 1] = { from: last.from, to: at };
  };

  for (const { occurredAt, start, end: stop, changes } of seatGroups(events)) {
    for (const change of changes) {
      if (change.seated) seated.add(change.playerId);
      else {
        seated.delete(change.playerId);
        end(change.playerId, occurredAt);
      }
      // Taken back as a mistake: like their sessions, their pauses are gone
      if (change.removed) spans.delete(change.playerId);
    }
    for (let i = start; i < stop; i++) {
      const event = events[i];
      if (event?.type !== "seat_pause" && event?.type !== "seat_resume") continue;
      const { playerId } = event;
      if (reversed.has(event.id) || !canPause(playerId)) continue;
      if (event.type === "seat_resume") end(playerId, occurredAt);
      else if (seated.has(playerId) && !open(playerId)) {
        spans.set(playerId, [...(spans.get(playerId) ?? []), { from: occurredAt }]);
      }
    }
  }
  return spans;
}

/** When the player's pause in effect began, or undefined if their time is running. */
export function pausedSince(
  events: readonly LedgerEvent[],
  playerId: string,
): Timestamp | undefined {
  const last = pausedSpans(events).get(playerId)?.at(-1);
  return last && last.to === undefined ? last.from : undefined;
}

/**
 * Sessions with the paused spans taken out. A session or span still open ends at `now`. A player
 * with no pauses keeps their sessions as they are.
 */
export function withoutPaused(
  sessions: readonly SeatSession[],
  paused: readonly SeatSession[],
  now: Timestamp,
): SeatSession[] {
  if (paused.length === 0) return [...sessions];
  return sessions.flatMap(({ from, to = now }) => {
    const pieces: SeatSession[] = [];
    let at = from;
    for (const span of paused) {
      const spanTo = span.to ?? now;
      // A zero-length pause takes nothing out, and leaves the session whole
      if (spanTo <= span.from || spanTo <= at || span.from >= to) continue;
      if (span.from > at) pieces.push({ from: at, to: span.from });
      at = Math.max(at, spanTo);
    }
    if (to > at) pieces.push({ from: at, to });
    return pieces;
  });
}

/** Total time in sessions. A session still open runs to `now`. */
export function seatedMs(sessions: readonly SeatSession[], now: Timestamp): number {
  return sessions.reduce((total, { from, to = now }) => total + Math.max(0, to - from), 0);
}

/** The parts of each session while the game clock ran. Sessions still open end at `now`. */
export function withinRuns(
  sessions: readonly SeatSession[],
  runs: readonly TimerRun[],
  now: Timestamp,
): SeatSession[] {
  return sessions.flatMap(({ from, to = now }) =>
    runs.flatMap((run) => {
      const start = Math.max(from, run.from);
      const end = Math.min(to, run.to);
      return end > start ? [{ from: start, to: end }] : [];
    }),
  );
}
