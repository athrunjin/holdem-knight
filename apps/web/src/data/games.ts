import { deleteGame, type Game, hasPlayerEvents, type LedgerEvent } from "@holdem-knight/core";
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
 * Deletes a game (ADR 0060): saved as any change of a game is, so it holds for a guest, in an
 * account and offline. Its summary and its players' copies go with it; one that cannot go now is
 * removed by the reports the next time they are read (`currentSummaries`). Its ledger stays as it
 * is (ADR 0005).
 */
export function useDeleteGame() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (game: Game) => {
      await repository.games.save(deleteGame(game, Date.now()));
      try {
        await repository.gameSummaries.remove(game.id);
        await repository.playerViews.remove(game.id);
      } catch {
        // The game itself is deleted. The reports take its summary and copies away later
      }
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: GAMES_KEY }),
        queryClient.invalidateQueries({ queryKey: ["game-summaries"] }),
        queryClient.invalidateQueries({ queryKey: ["ledger"] }),
      ]),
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
