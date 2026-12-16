import {
  areViewsCurrent,
  type ChargeClock,
  type Game,
  type GameSummary,
  gameSummary,
  isSummaryCurrent,
  type LedgerEvent,
  markBadDebts,
  markReceived,
  markTransfers,
  type Player,
  type PlayerGameView,
  type PlayerNames,
  playerGameViews,
  type Repository,
  settlementHurdle,
  standingSummary,
  summarizeByPlayer,
  type Transfer,
  type TransferState,
} from "@holdem-knight/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { chargeClock } from "@/lib/charges";
import { gameDay } from "@/lib/game-day";
import { repository } from ".";
import { setAsideOf } from "./set-aside";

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

/**
 * A settled game's summary as its books stand: worked out again, or, where they give no result
 * (`settlementHurdle`), the one `last` confirmed with the marks its transfers have now. A ledger
 * added to after the game was settled can do that, and figures from such books mean nothing. It
 * stands until the results are opened to be put right, when it goes as for any game opened again
 * (ADR 0049). With none kept there is only what the books say.
 */
function summaryNow(
  game: Game,
  events: readonly LedgerEvent[],
  last: GameSummary | undefined,
  clock: ChargeClock = chargeClock(game),
): { readonly summary: GameSummary; readonly standing: boolean } {
  return last && settlementHurdle(game, summarizeByPlayer(events))
    ? { summary: standingSummary(game, last), standing: true }
    : { summary: summarize(game, events, clock), standing: false };
}

/** Whether two summaries of the same transfers have them marked the same. */
const sameMarks = (one: GameSummary, other: GameSummary) =>
  one.transfers.every((transfer, i) => {
    const { done, doneAt, bad, badAt } = other.transfers[i] ?? {};
    return (
      transfer.done === done &&
      transfer.doneAt === doneAt &&
      transfer.bad === bad &&
      transfer.badAt === badAt
    );
  });

/** The summary kept for one game. */
const keptSummary = async (books: Repository, gameId: string) =>
  (await books.gameSummaries.list()).find(({ id }) => id === gameId);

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
 * `currentSummaries` makes it again. While the books give no result, the copies stay as the last
 * confirmed result wrote them (`summaryNow`).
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
      const last = await keptSummary(books, game.id);
      const { summary, standing } = summaryNow(game, events, last, clock);
      await books.gameSummaries.save(summary);
      if (standing) return;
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

interface TransferMarks {
  readonly gameId: string;
  readonly transfers: readonly Transfer[];
  /** Made, set down as bad debts, or back among the ones still to make */
  readonly to: TransferState;
}

/**
 * Moves transfers of a settled game between made, bad debt and still to make, from the game and
 * ledger as stored, not as a page last read them: a page that lists games confirms one line after
 * another faster than it reads them again, and would write its older copy over the mark before.
 * The game is saved as its settlement page would save it: complete while every transfer of its
 * plan is in, with its summary made again. Nothing is written where the game is missing or no
 * longer settled, whose transfers are gone.
 */
export async function writeTransferMarks(
  books: Repository,
  { gameId, transfers, to }: TransferMarks,
  now = Date.now(),
): Promise<void> {
  const game = await books.games.get(gameId);
  if (game?.status !== "settled") return;
  const events = await books.ledger.listByGame(gameId);
  const marked =
    to === "done"
      ? markTransfers(game, transfers, true, now)
      : to === "bad"
        ? markBadDebts(game, transfers, true, now)
        : markBadDebts(markTransfers(game, transfers, false), transfers, false);
  const last = await keptSummary(books, gameId).catch(() => undefined);
  const { summary } = summaryNow(marked, events, last);
  const next = markReceived(
    marked,
    summary.transfers.every(({ done }) => done),
  );
  await books.games.save(next);
  await followGame(next, events, books);
}

/** Marks transfers from a page that lists them across games (`writeTransferMarks`), in a queue. */
export function useMarkTransfers() {
  const queryClient = useQueryClient();
  return useMutation({
    // One queue for every game, so each confirmation builds on the one before
    scope: { id: "transfer-marks" },
    mutationFn: (marks: TransferMarks) => writeTransferMarks(repository, marks),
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
 * in from a backup, one whose summary could not be written, one whose ledger was added to since. A
 * summary left behind by a game that is no longer settled goes.
 *
 * The players' copies of each game follow its summary the same way (ADR 0055): written again
 * where they are missing, were cut from another summary or were written before copies held the
 * player's record, and gone with the summary. Copies are written again on their own, with the
 * summary left as it is.
 *
 * A game holding records this version cannot read is skipped whole (ADR 0061): its summary and
 * copies are neither made nor removed, and a summary kept for it shows as it is, where the game
 * itself can be read.
 */
export async function currentSummaries(books: Repository = repository): Promise<GameSummary[]> {
  const [games, kept, views, setAside] = await Promise.all([
    books.games.list(),
    books.gameSummaries.list(),
    // The copies are for players: reports never fail with them
    books.playerViews.list().catch(() => undefined),
    setAsideOf(books),
  ]);
  const { blocked, unreadable } = setAside;
  const byGame = new Map(kept.map((summary) => [summary.id, summary]));
  const settled = games.filter((game) => game.status === "settled" && !blocked.has(game.id));
  const lockedKept = kept.filter(({ id }) => blocked.has(id) && !unreadable.has(id));

  // The clock each summary made here was made by, for its copies
  const clocks = new Map<string, ChargeClock>();

  // Each ledger read only for the summary it makes, and let go with it: its events' IDs alone tell
  // whether the summary kept is still of it
  const summaries = await Promise.all(
    settled.map(async (game) => {
      const summary = byGame.get(game.id);
      if (summary && isSummaryCurrent(game, summary, await books.ledger.listIds(game.id))) {
        return summary;
      }
      const clock = chargeClock(game);
      const events = await books.ledger.listByGame(game.id);
      const { summary: made, standing } = summaryNow(game, events, summary, clock);
      // Looked at again each time while its books give no result, and kept as it is
      if (summary && standing && sameMarks(made, summary)) return made;
      clocks.set(game.id, clock);
      // Shown even if it cannot be kept this time
      await books.gameSummaries.save(made).catch(() => undefined);
      return made;
    }),
  );

  const settledIds = new Set(settled.map(({ id }) => id));
  await Promise.all(
    kept
      .filter(({ id }) => !settledIds.has(id) && !blocked.has(id))
      .map(({ id }) => books.gameSummaries.remove(id).catch(() => undefined)),
  );
  // The reports do not wait for the players' copies, which follow on their own. Where the last
  // pull could not read the copies, none is written until one does (ADR 0061)
  if (views && !setAside.copiesUnread) {
    followViewsLater(books, { settled, summaries, views, clocks, blocked });
  }
  return lockedKept.length === 0 ? summaries : [...summaries, ...lockedKept];
}

interface Following {
  readonly settled: readonly Game[];
  /** Each settled game's summary, in their order; missing for one that is not to be followed now */
  readonly summaries: readonly (GameSummary | undefined)[];
  readonly views: readonly PlayerGameView[];
  readonly clocks: ReadonlyMap<string, ChargeClock>;
  /** Games holding records this version cannot read, whose copies are left as they are */
  readonly blocked: ReadonlySet<string>;
  /** The last pull could not read the copies: none is written */
  readonly copiesUnread?: boolean;
}

/** The copies being brought up to date in a set of books, and whether to look again after. */
interface Run {
  done: Promise<void>;
  again: boolean;
  /** The clocks of the summaries made meanwhile, for the copies cut after them */
  readonly clocks: Map<string, ChargeClock>;
}

const following = new WeakMap<Repository, Run>();

/**
 * Brings the copies up to date once at a time in a set of books, in the background: two pages that
 * open together share the work, rather than both reading every game's ledger and writing its
 * copies. A call while a run is under way has the books looked at again once it ends, so a game
 * whose copies went out of date meanwhile is not left behind.
 */
function followViewsLater(books: Repository, state: Following) {
  const running = following.get(books);
  if (running) {
    running.again = true;
    for (const [id, clock] of state.clocks) running.clocks.set(id, clock);
    return;
  }
  const run: Run = {
    done: Promise.resolve(),
    again: false,
    clocks: new Map(state.clocks),
  };
  following.set(books, run);
  run.done = (async () => {
    let next: Following | undefined = state;
    while (next) {
      await followViews(books, next).catch(() => undefined);
      // Told and checked in one step: nothing can ask in between
      if (!run.again) break;
      run.again = false;
      next = await booksNow(books, run.clocks).catch(() => undefined);
    }
    following.delete(books);
  })();
}

/** What the books hold now, for a second look: only the summaries kept that are current. */
async function booksNow(
  books: Repository,
  clocks: ReadonlyMap<string, ChargeClock>,
): Promise<Following> {
  const [games, kept, views, { blocked, copiesUnread }] = await Promise.all([
    books.games.list(),
    books.gameSummaries.list(),
    books.playerViews.list(),
    setAsideOf(books),
  ]);
  const byGame = new Map(kept.map((summary) => [summary.id, summary]));
  const settled = games.filter((game) => game.status === "settled" && !blocked.has(game.id));
  const summaries = await Promise.all(
    settled.map(async (game) => {
      const summary = byGame.get(game.id);
      return summary && isSummaryCurrent(game, summary, await books.ledger.listIds(game.id))
        ? summary
        : undefined;
    }),
  );
  return { settled, summaries, views, clocks, blocked, copiesUnread };
}

/** Waits until the players' copies of a set of books have been brought up to date. */
export async function viewsFollowed(books: Repository = repository) {
  for (let run = following.get(books); run; run = following.get(books)) await run.done;
}

/**
 * Writes the copies of each settled game that are missing or out of date, one game after another,
 * each game's ledger read when its turn comes and let go after, so that the first time after an
 * update does not hold every ledger at once, and removes those of games no longer settled.
 */
async function followViews(
  books: Repository,
  { settled, summaries, views, clocks, blocked, copiesUnread }: Following,
) {
  if (copiesUnread) return;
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
  const left = [...viewsByGame.keys()].filter((id) => !settledIds.has(id) && !blocked.has(id));

  for (const { game, summary } of stale) {
    try {
      const events = await books.ledger.listByGame(game.id);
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
