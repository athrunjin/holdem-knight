import type { Game } from "@holdem-knight/core";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { LEAVE_MS } from "@/components/account/StepBack";
import { t } from "@/i18n";
import { still } from "@/lib/motion";

/**
 * What the rows of a list that deletes games share: which one is swiped open, one at a time
 * across the page, and the games kept listed while their deletion is written and they leave.
 */
export interface GameDeletion {
  /** The row swiped open, if any */
  readonly openId: string | undefined;
  readonly open: (id: string) => void;
  /** Closes the row, if it is the one open */
  readonly close: (id: string) => void;
  /** Games kept in the list while they are deleted, whatever the books say meanwhile */
  readonly held: ReadonlyMap<string, Game>;
  /** Games deleted and on their way out of the list, no longer counted */
  readonly leaving: ReadonlySet<string>;
  /** Keeps a game listed while its deletion is written */
  readonly hold: (game: Game) => void;
  /** Its deletion failed: the books still list it, and it is no longer held */
  readonly release: (id: string) => void;
  /** Its deletion is written: it leaves, and is dropped once it has */
  readonly deleted: (id: string) => void;
  /** What a reader is told, politely, once a game is deleted */
  readonly said: string;
}

const Deletion = createContext<GameDeletion | undefined>(undefined);

export const GameDeletionProvider = Deletion.Provider;

/** The deletion a row belongs to, given only on the lists that delete games. */
export const useGameDeletion = () => useContext(Deletion);

/** The state of a list that deletes games, for its provider. */
export function useGameDeletionState(): GameDeletion {
  const [openId, setOpenId] = useState<string>();
  const [held, setHeld] = useState<ReadonlyMap<string, Game>>(new Map());
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");

  const open = useCallback((id: string) => setOpenId(id), []);
  const close = useCallback(
    (id: string) => setOpenId((current) => (current === id ? undefined : current)),
    [],
  );
  const hold = useCallback((game: Game) => setHeld((was) => new Map(was).set(game.id, game)), []);
  const drop = useCallback((id: string) => {
    setHeld((was) => {
      const next = new Map(was);
      next.delete(id);
      return next;
    });
    setLeaving((was) => {
      const next = new Set(was);
      next.delete(id);
      return next;
    });
  }, []);
  const deleted = useCallback(
    (id: string) => {
      setLeaving((was) => new Set(was).add(id));
      // Told again for each game, though the words are the same
      setSaid((was) =>
        was === t.gamePages.deleteGame.deleted
          ? `${t.gamePages.deleteGame.deleted}​`
          : t.gamePages.deleteGame.deleted,
      );
      // Dropped from the list once it has left: a list gone meanwhile has nothing to drop
      window.setTimeout(() => drop(id), still() ? 0 : LEAVE_MS);
    },
    [drop],
  );

  return useMemo(
    () => ({ openId, open, close, held, leaving, hold, release: drop, deleted, said }),
    [openId, open, close, held, leaving, hold, drop, deleted, said],
  );
}

/**
 * The games a list shows: those the books list, and those held while they are deleted, newest
 * first as the books list them.
 */
export function withHeld(games: readonly Game[], held: ReadonlyMap<string, Game>): Game[] {
  if (held.size === 0) return [...games];
  const listed = new Set(games.map(({ id }) => id));
  const kept = [...held.values()].filter(({ id }) => !listed.has(id));
  if (kept.length === 0) return [...games];
  return [...games, ...kept].toSorted((a, b) => b.createdAt - a.createdAt);
}

/** Leaves out the games on their way out, for what a list counts. */
export const staying = (games: readonly Game[], deletion: GameDeletion | undefined) =>
  deletion ? games.filter(({ id }) => !deletion.leaving.has(id)) : games;
