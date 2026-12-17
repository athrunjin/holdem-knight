import { type Game, PERIOD_CHOICES } from "@holdem-knight/core";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from "lucide-react";
import {
  blindsChip,
  CURRENCY_ORDER,
  FilterBar,
  type FilterChip,
  ratioChip,
} from "@/components/FilterBar";
import { GameListRow } from "@/components/game/GameListRow";
import { OPTION_MARKS } from "@/components/game/GameOptions";
import { staying, useGameDeletion } from "@/components/game/game-deletion";
import { TextMenu } from "@/components/TextMenu";
import { useGameSummaries } from "@/data/summaries";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { dayOf } from "@/lib/game-day";
import {
  clearedView,
  DEFAULT_HISTORY_STATE,
  GAME_OPTIONS,
  type HistoryState,
  type HistoryView,
  historyGames,
  historyInForce,
  parseHistoryState,
} from "@/lib/game-history";
import { type IncomeFilter, matchesFilter } from "@/lib/income-filter";
import { periodName } from "@/lib/period-names";
import { useStoredState } from "@/lib/stored-state";

/** The options a listed game may have on, each in its own color while it is on. */
const OPTION_SWITCHES = GAME_OPTIONS.map((option) => ({
  value: option,
  label: OPTION_MARKS[option].label,
  className: OPTION_MARKS[option].className,
}));

export const chevronClass = (open: boolean) =>
  cn("size-5 text-muted transition-transform", open && "rotate-180");

interface FoldHeadingProps {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}

/** A section's heading, which folds and unfolds it: the title with its number of games. */
export function FoldHeading({ title, count, open, onToggle }: FoldHeadingProps) {
  return (
    <h2>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center justify-between px-1 font-medium"
      >
        <span>
          {title} ({count})
        </span>
        <ChevronDown className={chevronClass(open)} aria-hidden />
      </button>
    </h2>
  );
}

/**
 * The order and the fold at the end of a list's heading: each a 44px target, their icons 36px
 * apart as they always were. The order's target reaches 8px further left and the fold's 8px further
 * right, each icon held to the side they share, so the two never overlap and nothing else moves.
 */
const iconButton = "grid h-11 w-11 shrink-0 items-center text-muted";
export const sortButtonClass = cn(iconButton, "-ml-2 justify-items-end pr-2");
/** Pulled out 4px more than the order, so its chevron lines up with the ones on the sections above */
export const foldButtonClass = cn(iconButton, "-mr-3 justify-items-start pl-2");

/**
 * Settled games, which come back the way they were left: unfolded at first. Folded, the heading
 * has only their number. Unfolded, the heading carries the period after the title, with the
 * number of games listed, and the order and the fold at the right; under it the filter bar, then
 * the list.
 */
export function HistorySection({
  games,
  title = t.gamePages.list.pastGames,
  storageKey = "games-list.history.2",
  initial = DEFAULT_HISTORY_STATE,
  playerId,
  narrowedTo,
  card = false,
  back,
  deletable = false,
}: {
  games: readonly Game[];
  title?: string;
  /** Where the section keeps how it was left: one key for each page that has one */
  storageKey?: string;
  /** How it is before it has been left any way */
  initial?: HistoryState;
  /** Each game shows this player's result in place of the organizer's */
  playerId?: string;
  /**
   * The currency, ratio and blinds chosen above the section, as chosen, in place of its own: its
   * bar then has only the unsettled switch and the options.
   */
  narrowedTo?: IncomeFilter;
  /**
   * In a card of its own, as on 我的: folded, its heading then also names the period, with the
   * number of games under it and the section's own filters
   */
  card?: boolean;
  /** Where its games lead back to, in place of the player's page */
  back?: "me" | undefined;
  /**
   * Its rows can be swiped aside to delete their games: only on 牌局's Host face, within its
   * list's deletion. A game on its way out is no longer counted
   */
  deletable?: boolean;
}) {
  const [state, setState] = useStoredState(storageKey, initial, parseHistoryState);
  // Whether a game is settled up is read from its summary
  const { data: summaries } = useGameSummaries();
  const { open } = state;
  // Narrowed from above, the section's own currency, ratio and blinds are not read
  const view: HistoryView = narrowedTo
    ? { ...state.view, currency: "all", ratio: [], blinds: [] }
    : state.view;
  const listed = narrowedTo ? games.filter((game) => matchesFilter(game, narrowedTo)) : games;
  // What is counted leaves out the games on their way out of the list
  const deletion = useGameDeletion();
  const counted = deletable ? staying(listed, deletion) : listed;
  const setOpen = (next: boolean) => setState({ ...state, open: next });
  const change = (part: Partial<HistoryView>) =>
    setState({ ...state, view: { ...state.view, ...part } });

  const today = dayOf(Date.now());
  const frame = card ? "rounded-2xl border border-line bg-surface px-3" : undefined;

  if (!open) {
    return (
      <section className={frame}>
        {card ? (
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
                {`${periodName(view.period, today)} (${historyGames(counted, view, today, summaries).length})`}
              </span>
              <ChevronDown className={cn(chevronClass(false), "ml-auto shrink-0")} aria-hidden />
            </button>
          </h2>
        ) : (
          <FoldHeading
            title={title}
            count={counted.length}
            open={false}
            onToggle={() => setOpen(true)}
          />
        )}
      </section>
    );
  }

  const shown = historyGames(listed, view, today, summaries);
  const shownCount = deletable ? staying(shown, deletion).length : shown.length;
  // Each period is listed with the number of games it would show under the filters in force
  const periods = PERIOD_CHOICES.map((value) => ({
    value,
    label: `${periodName(value, today)} (${
      value === view.period
        ? shownCount
        : historyGames(counted, { ...view, period: value }, today, summaries).length
    })`,
  }));
  // What the panel offers is what the games behind it have: none of a kind, no row
  const inForce = historyInForce(listed, view, today, summaries);
  const { choices } = inForce;

  const unsettled: FilterChip[] = choices.unsettled
    ? [
        {
          kind: "toggle",
          label: t.gamePages.list.unsettledRow,
          option: t.gamePages.list.unsettled,
          on: inForce.onlyUnsettled,
          onChange: (onlyUnsettled) => change({ onlyUnsettled }),
        },
      ]
    : [];
  const options: FilterChip = {
    // Every option starts on. Switching one off leaves out the games that have it. A switch only
    // for what some game behind it has, and one switched off before for no game is on again
    kind: "multi",
    label: t.ui.filterBar.options,
    values: OPTION_SWITCHES.filter(({ value }) => choices.options.includes(value)),
    on: view.options,
    onChange: (on) =>
      change({
        options: GAME_OPTIONS.filter(
          (option) => on.includes(option) || !choices.options.includes(option),
        ),
      }),
  };
  const ratio = ratioChip(choices, inForce.ratio, view.currency, (ratio) => change({ ratio }));
  const blinds = blindsChip(choices, inForce.blinds, (blinds) => change({ blinds }));
  const cleared = clearedView(state.view);

  return (
    <section className={cn(frame, card && "pb-3")}>
      {/* The title, the period and the number share one baseline, whatever font each falls to.
          In a card, the title line of the cards above it, as when folded */}
      <div
        className={cn(
          "flex min-h-11",
          card ? "items-center text-sm" : "items-baseline font-medium",
        )}
      >
        <h2 className="shrink-0">
          <button
            type="button"
            aria-expanded
            onClick={() => setOpen(false)}
            className={cn(
              "relative min-h-11 pl-1 after:absolute after:inset-y-0 after:left-0 after:-right-2",
              card && "text-muted",
            )}
          >
            {title}
          </button>
        </h2>
        <span aria-hidden className={cn("text-muted", card ? "mx-1.5" : "px-1.5")}>
          ·
        </span>
        <TextMenu
          label={t.gamePages.list.played}
          options={periods}
          value={view.period}
          onChange={(period) => change({ period })}
          {...(card && { className: "font-medium" })}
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
            className={cn(sortButtonClass, !view.newestFirst && "text-highlight")}
          >
            {view.newestFirst ? (
              <ArrowDownWideNarrow className="size-5" aria-hidden />
            ) : (
              <ArrowUpNarrowWide className="size-5" aria-hidden />
            )}
          </button>
          <button
            type="button"
            aria-label={t.gamePages.list.collapsePastGames}
            onClick={() => setOpen(false)}
            className={foldButtonClass}
          >
            <ChevronDown className={chevronClass(true)} aria-hidden />
          </button>
        </div>
      </div>
      <FilterBar
        announce={t.ui.filterBar.games(shownCount)}
        {...(!narrowedTo && {
          currency: {
            value: view.currency,
            // On 牌局 the games of every currency can be listed together
            options: CURRENCY_ORDER,
            // Another currency has its own ratios and blinds
            onChange: (currency) => change({ currency, ratio: [], blinds: [] }),
          },
        })}
        // In the panel under 筛选, in this order, 比例 last. Narrowed from above, only the section's own two
        filters={narrowedTo ? [...unsettled, options] : [...unsettled, blinds, options, ratio]}
        // Narrowed from above, only the section's own two filters go back
        onClear={() =>
          change(
            narrowedTo
              ? { onlyUnsettled: cleared.onlyUnsettled, options: cleared.options }
              : cleared,
          )
        }
      />
      {shown.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-2">
          {shown.map((game) => (
            <GameListRow
              key={game.id}
              game={game}
              {...(playerId !== undefined && { playerId })}
              back={back}
              deletable={deletable}
            />
          ))}
        </ul>
      ) : (
        <p className="px-1 py-2 text-sm text-muted">
          {games.length > 0 ? t.gamePages.list.noGamesMatch : t.gamePages.list.noGamesYet}
        </p>
      )}
    </section>
  );
}
