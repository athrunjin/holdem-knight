import { inPeriod, PERIOD_CHOICES, type PeriodChoice, periodOf } from "@holdem-knight/core";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from "lucide-react";
import { GameListRow } from "@/components/game/GameListRow";
import { chevronClass, FoldHeading } from "@/components/game/HistorySection";
import { TextMenu } from "@/components/TextMenu";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { dayOf } from "@/lib/game-day";
import { type HistoryState, type HistoryView, parseHistoryState } from "@/lib/game-history";
import { periodName } from "@/lib/period-names";
import type { PlayedRow } from "@/lib/played-games";
import { useStoredState } from "@/lib/stored-state";

/** One game the card lists, with the row it is drawn as. */
export interface PlayedEntry {
  readonly id: string;
  readonly startedAt: number;
  readonly row: PlayedRow;
}

/** Kept 36px wide so the two icons at the end of the heading sit close together, as on 牌局. */
const iconButton = "grid h-11 w-9 shrink-0 place-items-center text-muted";

const inDays = (games: readonly PlayedEntry[], period: PeriodChoice, today: string) => {
  const days = periodOf(period, today);
  return games.filter((game) => inPeriod(days, game.row.day));
};

/**
 * The 牌局 card of 我的's Player face where games of other hosts are listed with the account's
 * own: the frame, heading and fold of `HistorySection` in a card, kept in the same place, over the
 * games the bar above narrows to, each in the Host face's row. It has no bar of its own, as its
 * filters read a host's game, which a game read from another host is not: only the period and
 * the order apply. `plain` is the form for 牌局's Player face, as its Host face's settled section
 * is: no card, the heading and the rows straight on the page.
 */
export function PlayedHistory({
  games,
  anyGames,
  title,
  storageKey,
  initial,
  plain = false,
}: {
  /** Narrowed by the bar above */
  games: readonly PlayedEntry[];
  /** Whether the account played any game at all, before the bar narrows them */
  anyGames: boolean;
  title: string;
  storageKey: string;
  initial: HistoryState;
  /** On the page itself, as 牌局's Host face lists its settled games, rather than in a card */
  plain?: boolean;
}) {
  const [state, setState] = useStoredState(storageKey, initial, parseHistoryState);
  const { open, view } = state;
  const today = dayOf(Date.now());
  const setOpen = (next: boolean) => setState({ ...state, open: next });
  const change = (part: Partial<HistoryView>) => setState({ ...state, view: { ...view, ...part } });
  const shown = inDays(games, view.period, today).toSorted((a, b) =>
    view.newestFirst ? b.startedAt - a.startedAt : a.startedAt - b.startedAt,
  );
  const frame = plain ? undefined : "rounded-2xl border border-line bg-surface px-3";

  if (!open && plain) {
    return (
      <section>
        <FoldHeading
          title={title}
          count={games.length}
          open={false}
          onToggle={() => setOpen(true)}
        />
      </section>
    );
  }

  if (!open) {
    return (
      <section className={frame}>
        <h2>
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setOpen(true)}
            // The title line of the cards above it: a muted name, `·`, then what it is of
            className="flex min-h-11 w-full items-center px-1 text-left text-sm"
          >
            <span className="shrink-0 text-muted">{title}</span>
            <span aria-hidden className="mx-1.5 text-muted">
              ·
            </span>
            <span className="min-w-0 truncate font-medium">
              {`${periodName(view.period, today)} (${shown.length})`}
            </span>
            <ChevronDown className={cn(chevronClass(false), "ml-auto shrink-0")} aria-hidden />
          </button>
        </h2>
      </section>
    );
  }

  // Each period is listed with the number of games it would show
  const periods = PERIOD_CHOICES.map((value) => ({
    value,
    label: `${periodName(value, today)} (${
      value === view.period ? shown.length : inDays(games, value, today).length
    })`,
  }));

  return (
    <section className={cn(frame, !plain && "pb-3")}>
      {/* As `HistorySection`'s heading: on the page, the title, the period and the number on one
          baseline; in a card, the title line of the cards above it */}
      <div
        className={cn(
          "flex min-h-11",
          plain ? "items-baseline font-medium" : "items-center text-sm",
        )}
      >
        <h2 className="shrink-0">
          <button
            type="button"
            aria-expanded
            onClick={() => setOpen(false)}
            className={cn("min-h-11 pl-1", !plain && "text-muted")}
          >
            {title}
          </button>
        </h2>
        <span aria-hidden className={cn("text-muted", plain ? "px-1.5" : "mx-1.5")}>
          ·
        </span>
        <TextMenu
          label={t.gamePages.list.played}
          options={periods}
          value={view.period}
          onChange={(period) => change({ period })}
          {...(!plain && { className: "font-medium" })}
        />
        <div className="ml-auto flex shrink-0 self-center">
          <button
            type="button"
            aria-label={
              view.newestFirst
                ? t.gamePages.list.sortedByTimeNewestFirst
                : t.gamePages.list.sortedByTimeOldestFirst
            }
            onClick={() => change({ newestFirst: !view.newestFirst })}
            className={cn(iconButton, !view.newestFirst && "text-highlight")}
          >
            {view.newestFirst ? (
              <ArrowDownWideNarrow className="size-5" aria-hidden />
            ) : (
              <ArrowUpNarrowWide className="size-5" aria-hidden />
            )}
          </button>
          {/* Pulled out so its chevron lines up with the ones on the sections above */}
          <button
            type="button"
            aria-label={t.gamePages.list.collapsePastGames}
            onClick={() => setOpen(false)}
            className={cn(iconButton, "-mr-1")}
          >
            <ChevronDown className={chevronClass(true)} aria-hidden />
          </button>
        </div>
      </div>
      {shown.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-2">
          {shown.map((game) => (
            <GameListRow key={game.id} played={game.row} />
          ))}
        </ul>
      ) : (
        <p className="px-1 py-2 text-sm text-muted">
          {anyGames ? t.gamePages.list.noGamesMatch : t.gamePages.list.noGamesYet}
        </p>
      )}
    </section>
  );
}
