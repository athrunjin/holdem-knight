import {
  adjustHands,
  type HandChange,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  latestCashOut,
  ORGANIZER_PLAYER_ID,
  pausedSince,
  RAKE_PLAYER_ID,
  type Repository,
  summarizeByPlayer,
} from "@holdem-knight/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { currentOrganizerId, repository } from ".";

export function newEventMeta(gameId: string, occurredAt = Date.now()) {
  return {
    id: crypto.randomUUID(),
    organizerId: currentOrganizerId(),
    gameId,
    occurredAt,
  };
}

/** Writes for one game run in a queue, so each rapid tap builds on the previous result. */
function ledgerScope(gameId: string) {
  return { id: `ledger-${gameId}` };
}

export function useLedger(gameId: string) {
  return useQuery({
    queryKey: ["ledger", gameId, "events"],
    queryFn: () => repository.ledger.listByGame(gameId),
  });
}

/**
 * Appends one event. A reversal is checked against the ledger as stored first, and an event
 * already taken back (by a double tap, or on another device) is not taken back again.
 */
export async function writeEvent(
  books: Pick<Repository, "ledger">,
  event: LedgerEvent,
): Promise<void> {
  if (event.type === "reversal") {
    const events = await books.ledger.listByGame(event.gameId);
    const taken = events.some(
      (e) => e.type === "reversal" && e.reversedEventId === event.reversedEventId,
    );
    if (taken) return;
  }
  await books.ledger.append(event);
}

export function useAppendEvent(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: (event: LedgerEvent) => writeEvent(repository, event),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}

/** Events that bring a player to the new hand count. They share a timestamp so they count as one change. */
export function handEvents(gameId: string, events: readonly LedgerEvent[], input: HandsInput) {
  const { playerId, handChips, change } = input;
  const occurredAt = Date.now();
  const { reversedEventIds, buy } = adjustHands(events, playerId, handChips, change);
  return [
    ...reversedEventIds.map(
      (reversedEventId): LedgerEvent => ({
        ...newEventMeta(gameId, occurredAt),
        type: "reversal",
        reversedEventId,
      }),
    ),
    ...(buy ? [{ ...newEventMeta(gameId, occurredAt), ...buy, playerId }] : []),
  ];
}

export interface HandsInput {
  readonly playerId: string;
  readonly handChips: number;
  readonly change: HandChange;
}

export function useAdjustHands(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: async (input: HandsInput) => {
      const events = await repository.ledger.listByGame(gameId);
      await repository.ledger.appendAll(handEvents(gameId, events, input));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}

/**
 * One player leaves now, with the chips the organizer saw on the page. The ledger is read as
 * stored first: a player no longer at the table is not cashed out again, which would count their
 * chips twice.
 */
export async function writeLeave(
  books: Pick<Repository, "ledger">,
  gameId: string,
  { playerId, chips }: { readonly playerId: string; readonly chips: number },
  leftAt = Date.now(),
): Promise<void> {
  const events = await books.ledger.listByGame(gameId);
  if (!summarizeByPlayer(events).some((p) => p.playerId === playerId && p.seated)) return;
  await books.ledger.append({
    ...newEventMeta(gameId, leftAt),
    type: "cash_out",
    playerId,
    chips,
  });
}

export function useLeaveTable(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: (input: { readonly playerId: string; readonly chips: number }) =>
      writeLeave(repository, gameId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}

/** Every seated player leaves with their current stack, in one write. */
export function useLeaveAll(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: async () => {
      const events = await repository.ledger.listByGame(gameId);
      const leftAt = Date.now();
      await repository.ledger.appendAll(
        summarizeByPlayer(events)
          .filter((player) => player.seated)
          .map(
            ({ playerId, stackChips }): LedgerEvent => ({
              ...newEventMeta(gameId, leftAt),
              type: "cash_out",
              playerId,
              chips: stackChips,
            }),
          ),
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}

/**
 * Brings the given players back to the table in one write, by taking back each one's cash-out in
 * the ledger as stored. Writes nothing for a player already back at the table, and one reversal
 * for a player named twice.
 */
export async function writeReturns(
  books: Pick<Repository, "ledger">,
  gameId: string,
  playerIds: readonly string[],
  returnedAt = Date.now(),
): Promise<void> {
  const events = await books.ledger.listByGame(gameId);
  const reversals = [...new Set(playerIds)].flatMap((playerId): LedgerEvent[] => {
    const cashOut = latestCashOut(events, playerId);
    if (!cashOut) return [];
    return [{ ...newEventMeta(gameId, returnedAt), type: "reversal", reversedEventId: cashOut.id }];
  });
  if (reversals.length > 0) await books.ledger.appendAll(reversals);
}

/** Brings players back to the table: one, or everyone who left. */
export function useReturnAll(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: (playerIds: readonly string[]) => writeReturns(repository, gameId, playerIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}

/** Whether to pause a player's time or start it again: the state the page showed was asked for. */
export interface SeatPauseInput {
  readonly playerId: string;
  readonly pause: boolean;
}

/**
 * Pauses or resumes a seated player's time (ADR 0062), from the game and ledger as stored. Writes
 * nothing where the game is missing or not at the table (open or settling), the player is not
 * seated or is a seat or the organizer, or their time already is as asked. Otherwise one event,
 * appended as any other, so a locked game refuses it (ADR 0061).
 */
export async function writeSeatPause(
  books: Pick<Repository, "games" | "ledger">,
  gameId: string,
  { playerId, pause }: SeatPauseInput,
  occurredAt = Date.now(),
): Promise<void> {
  const game = await books.games.get(gameId);
  if (game?.status !== "open" && game?.status !== "settling") return;
  if (
    playerId === INSURANCE_PLAYER_ID ||
    playerId === RAKE_PLAYER_ID ||
    playerId === ORGANIZER_PLAYER_ID
  ) {
    return;
  }
  const events = await books.ledger.listByGame(gameId);
  const seated = summarizeByPlayer(events).some((p) => p.playerId === playerId && p.seated);
  if (!seated) return;
  if ((pausedSince(events, playerId) !== undefined) === pause) return;
  await books.ledger.append({
    ...newEventMeta(gameId, occurredAt),
    type: pause ? "seat_pause" : "seat_resume",
    playerId,
  });
}

/** Pauses or resumes one seated player's time; takes the intent, never a toggle. */
export function useSeatPause(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: ledgerScope(gameId),
    mutationFn: (input: SeatPauseInput) => writeSeatPause(repository, gameId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ledger", gameId] }),
  });
}
