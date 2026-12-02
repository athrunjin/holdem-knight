import {
  deleteGame,
  type Game,
  hasPlayerEvents,
  type LedgerEvent,
  type Repository,
  type Timestamp,
} from "@holdem-knight/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repository } from ".";
import { seatEvents } from "./insurance";
import { newEventMeta } from "./ledger";

const GAMES_KEY = ["games"] as const;

/**
 * Whether a game is shown anywhere: every game but a deleted one, which is kept with its ledger
 * and shown nowhere (ADR 0060). The status alone says so.
 */
export const isShown = (game: Pick<Game, "status">) => game.status !== "deleted";

// Left out as they are read, so what is kept under the key stays what the books hold
const shownGames = (games: Game[]) => games.filter(isShown);
const shownGame = (game: Game | null) => (game && isShown(game) ? game : null);

/** The games the pages list, newest first: a deleted game is left out. */
export function useGames() {
  return useQuery({
    queryKey: GAMES_KEY,
    queryFn: () => repository.games.list(),
    select: shownGames,
  });
}

/** A game by its ID, or `null` where there is none or it has been deleted. */
export function useGame(id: string) {
  return useQuery({
    queryKey: [...GAMES_KEY, id],
    queryFn: async () => (await repository.games.get(id)) ?? null,
    select: shownGame,
  });
}

export function useHasLedgerEvents(gameId: string) {
  return useQuery({
    queryKey: ["ledger", gameId, "has-events"],
    queryFn: async () => hasPlayerEvents(await repository.ledger.listByGame(gameId)),
  });
}

export function useSaveGame() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (game: Game) => repository.games.save(game),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: GAMES_KEY }),
  });
}

/**
 * Deletes a game in a set of books (ADR 0060), from the game as it is stored now, not as a page
 * last read it: a page whose list has not caught up would otherwise write its older copy over what
 * was kept since, its marks, its settlement and the status it is deleted from. Saved as any change
 * of a game is, so it holds for a guest, in an account and offline. A game not there, or already
 * deleted, is not written again. Its summary and its players' copies go with it, each on its own;
 * one that cannot go now is removed by the reports the next time they are read
 * (`currentSummaries`). Its ledger stays as it is (ADR 0005).
 */
export async function deleteStoredGame(
  id: string,
  now: Timestamp,
  books: Pick<Repository, "games" | "gameSummaries" | "playerViews"> = repository,
) {
  const stored = await books.games.get(id);
  if (stored && isShown(stored)) await books.games.save(deleteGame(stored, now));
  // The game itself is deleted. What cannot go now, the reports take away later
  await books.gameSummaries.remove(id).catch(() => undefined);
  await books.playerViews.remove(id).catch(() => undefined);
}

/**
 * Deletes a game (`deleteStoredGame`), then reads the books again. `beforeRefresh` runs once the
 * deletion is written and before they are read again, so a page about the game can be left before
 * the game goes from under it.
 */
export function useDeleteGame({
  beforeRefresh,
}: {
  beforeRefresh?: (() => unknown) | undefined;
} = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (game: Pick<Game, "id">) => deleteStoredGame(game.id, Date.now()),
    onSuccess: async () => {
      try {
        await beforeRefresh?.();
      } catch {
        // The deletion is written all the same: the books are read again below
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: GAMES_KEY }),
        queryClient.invalidateQueries({ queryKey: ["game-summaries"] }),
        queryClient.invalidateQueries({ queryKey: ["ledger"] }),
      ]);
    },
  });
}

/** Saves the game and keeps its insurance seat in step with the settings. */
export function useSaveGameSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (game: Game) => {
      await repository.games.save(game);
      const events = await repository.ledger.listByGame(game.id);
      await repository.ledger.appendAll(seatEvents(game, events));
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: GAMES_KEY }),
        queryClient.invalidateQueries({ queryKey: ["ledger"] }),
      ]),
  });
}

interface StartGameInput {
  readonly game: Game;
  /** Players who sit down at the start, each buying in one hand. */
  readonly playerIds: readonly string[];
}

/** Saves a new game, then seats the insurance seat and the starting players in one write. */
export function useStartGame() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ game, playerIds }: StartGameInput) => {
      await repository.games.save(game);
      const { id, createdAt, handChips } = game;
      // New games always count in hands
      const buyIns =
        handChips === undefined
          ? []
          : playerIds.map(
              (playerId): LedgerEvent => ({
                ...newEventMeta(id, createdAt),
                type: "buy_in",
                playerId,
                chips: handChips,
              }),
            );
      await repository.ledger.appendAll([...seatEvents(game, []), ...buyIns]);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: GAMES_KEY }),
        queryClient.invalidateQueries({ queryKey: ["ledger"] }),
      ]),
  });
}
