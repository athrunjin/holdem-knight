import {
  areViewsCurrent,
  type ChargeClock,
  type Game,
  type GameSummary,
  gameSummary,
  isSummaryCurrent,
  isTransferDone,
  type LedgerEvent,
  markBadDebts,
  markReceived,
  markTransfers,
  type Player,
  type PlayerGameView,
  type PlayerNames,
  playerGameViews,
  type Repository,
  type Transfer,
  type TransferState,
} from "@holdem-knight/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { chargeClock } from "@/lib/charges";
import { gameDay } from "@/lib/game-day";
import { repository } from ".";

const SUMMARIES_KEY = ["game-summaries"] as const;

/**
 * The summary of a settled game, as the settlement page shows its results. A game settled without
 * its time is summarized at `now`, so its copies are cut by the same clock (`viewsOf`).
 */
export function summarize(
  game: Game,
  events: readonly LedgerEvent[],
  clock: ChargeClock = chargeClock(game),
): GameSummary {
  return gameSummary(game, events, { clock, day: gameDay(game) });
}

/** What the books call each record now, which the players' copies name the other side by. */
const namesOf = (players: readonly Player[]): PlayerNames =>
  new Map(players.map(({ id, name }) => [id, name]));

/**
 * The copies of a settled game that its players read, cut from its summary and its ledger (ADR
 * 0055): one for every player in it but the host's own record, with what their card on the
 * settlement page is made of: their entries of the game's record, their charges and the insurance
 * they take. Only records the books have get one: the right to read a copy follows a record,
 * and the account refuses a copy of a record it does not have.
 *
 * `clock` is the one the summary was made by, where it is known. A summary kept from before is cut
 * by the game's clock now, which for a game settled without its time or time zone can work its
 * charges out otherwise: those players' copies are written without their lines, and marked.
 */
export function viewsOf(
  game: Game,
  summary: GameSummary,
  events: readonly LedgerEvent[],
  players: readonly Player[],
  clock: ChargeClock = chargeClock(game),
): PlayerGameView[] {
  const names = namesOf(players);
  return playerGameViews(game, summary, { events, clock }, names).filter(({ playerId }) =>
    names.has(playerId),
  );
}

/**
 * Keeps a game's summary in step with it, and its players' copies with the summary: written for a
 * settled game, gone for any other. One that could not be written loses nothing, since
 * `currentSummaries` makes it again.
 */
export async function followGame(
  game: Game,
  events: readonly LedgerEvent[],
  books: Repository = repository,
) {
  try {
    if (game.status === "settled") {
      // One clock for the summary and its copies
      const clock = chargeClock(game);
      const summary = summarize(game, events, clock);
      await books.gameSummaries.save(summary);
      const players = await books.players.list();
      await books.playerViews.replace(game.id, viewsOf(game, summary, events, players, clock));
    } else {
      await books.gameSummaries.remove(game.id);
      await books.playerViews.remove(game.id);
    }
  } catch {
    // The game itself is saved. Reports put the summary right the next time they are read
  }
}

/**
 * Saves a game from its settlement page, and its summary with it: when the settlement is
 * confirmed, when a transfer is marked or the plan changes after that, and not at all once the
 * results are opened again (ADR 0049).
 */
export function useSaveSettlement(events: readonly LedgerEvent[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (game: Game) => {
      await repository.games.save(game);
      await followGame(game, events);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["games"] }),
        queryClient.invalidateQueries({ queryKey: SUMMARIES_KEY }),
      ]),
  });
}

/**
 * Moves transfers of a settled game between made, bad debt and still to make, from a page that
 * lists them across games. The
 * game is saved as its settlement page would save it: complete while every transfer of its plan
 * is in, with its summary made again.
 */
export function useMarkTransfers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      game,
      summary,
      transfers,
      to,
    }: {
      game: Game;
      /** The game's summary, whose transfers are those of its plan */
      summary: GameSummary;
      transfers: readonly Transfer[];
      /** Made, set down as bad debts, or back among the ones still to make */
      to: TransferState;
    }) => {
      const now = Date.now();
      const marked =
        to === "done"
          ? markTransfers(game, transfers, true, now)
          : to === "bad"
            ? markBadDebts(game, transfers, true, now)
            : markBadDebts(markTransfers(game, transfers, false), transfers, false);
      const next = markReceived(
        marked,
        summary.transfers.every((transfer) => isTransferDone(marked, transfer)),
      );
      await repository.games.save(next);
      await followGame(next, await repository.ledger.listByGame(game.id));
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["games"] }),
        queryClient.invalidateQueries({ queryKey: SUMMARIES_KEY }),
      ]),
  });
}

/**
 * The summary of every settled game, each as its game stands now. One that is missing or out of
 * date is worked out from the ledger and kept: a game settled before summaries were, one brought
 * in from a backup, one whose summary could not be written. A summary left behind by a game that
 * is no longer settled goes.
 *
 * The players' copies of each game follow its summary the same way (ADR 0055): written again
 * where they are missing, were cut from another summary or were written before copies held the
 * player's record, and gone with the summary. Copies are written again on their own, with the
 * summary left as it is.
 */
export async function currentSummaries(books: Repository = repository): Promise<GameSummary[]> {
  const [games, kept, views] = await Promise.all([
    books.games.list(),
    books.gameSummaries.list(),
    // The copies are for players: reports never fail with them
    books.playerViews.list().catch(() => undefined),
  ]);
  const byGame = new Map(kept.map((summary) => [summary.id, summary]));
  const settled = games.filter((game) => game.status === "settled");
  // Each game's ledger read once, by its summary and its copies alike
  const ledgers = new Map<string, Promise<LedgerEvent[]>>();
  const ledgerOf = (gameId: string) => {
    const read = ledgers.get(gameId) ?? books.ledger.listByGame(gameId);
    ledgers.set(gameId, read);
    return read;
  };

  // The clock each summary made here was made by, for its copies
  const clocks = new Map<string, ChargeClock>();

  const summaries = await Promise.all(
    settled.map(async (game) => {
      const summary = byGame.get(game.id);
      if (summary && isSummaryCurrent(game, summary)) return summary;
      const clock = chargeClock(game);
      clocks.set(game.id, clock);
      const made = summarize(game, await ledgerOf(game.id), clock);
      // Shown even if it cannot be kept this time
      await books.gameSummaries.save(made).catch(() => undefined);
      return made;
    }),
  );

  const settledIds = new Set(settled.map(({ id }) => id));
  await Promise.all([
    ...kept
      .filter(({ id }) => !settledIds.has(id))
      .map(({ id }) => books.gameSummaries.remove(id).catch(() => undefined)),
    ...(views ? [followViewsOnce(books, { settled, summaries, views, ledgerOf, clocks })] : []),
  ]);
  return summaries;
}

interface Following {
  readonly settled: readonly Game[];
  readonly summaries: readonly GameSummary[];
  readonly views: readonly PlayerGameView[];
  readonly ledgerOf: (gameId: string) => Promise<LedgerEvent[]>;
  readonly clocks: ReadonlyMap<string, ChargeClock>;
}

/** The copies being brought up to date in each set of books, which a second call waits for. */
const following = new WeakMap<Repository, Promise<void>>();

/**
 * Brings the copies up to date once at a time in a set of books: two pages that open together
 * share the work, rather than both reading every game's ledger and writing its copies.
 */
function followViewsOnce(books: Repository, state: Following): Promise<void> {
  const running = following.get(books);
  if (running) return running;
  const work = followViews(books, state).finally(() => following.delete(books));
  following.set(books, work);
  return work;
}

/**
 * Writes the copies of each settled game that are missing or out of date, one game after another
 * so that the first time after an update does not read every ledger at once, and removes those of
 * games no longer settled.
 */
async function followViews(
  books: Repository,
  { settled, summaries, views, ledgerOf, clocks }: Following,
) {
  const players = await books.players.list().catch(() => undefined);
  if (!players) return;
  const records = new Set(players.map(({ id }) => id));
  const viewsByGame = new Map<string, PlayerGameView[]>();
  for (const view of views) {
    viewsByGame.set(view.gameId, [...(viewsByGame.get(view.gameId) ?? []), view]);
  }
  const stale = settled.flatMap((game, i) => {
    const summary = summaries[i];
    const kept = viewsByGame.get(game.id) ?? [];
    return summary && !areViewsCurrent(summary, kept, (id) => records.has(id))
      ? [{ game, summary }]
      : [];
  });
  const settledIds = new Set(settled.map(({ id }) => id));
  const left = [...viewsByGame.keys()].filter((id) => !settledIds.has(id));

  for (const { game, summary } of stale) {
    try {
      const events = await ledgerOf(game.id);
      const copies = viewsOf(game, summary, events, players, clocks.get(game.id));
      await books.playerViews.replace(game.id, copies);
    } catch {
      // Made again the next time the summaries are brought up to date
    }
  }
  await Promise.all(left.map((id) => books.playerViews.remove(id).catch(() => undefined)));
}

/** Read again each time a page that shows them opens, since any game may have been settled since. */
export function useGameSummaries() {
  return useQuery({ queryKey: SUMMARIES_KEY, queryFn: () => currentSummaries(), staleTime: 0 });
}
