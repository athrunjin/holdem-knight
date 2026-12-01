import {
  type Cents,
  CURRENCIES,
  type Currency,
  type PeriodChoice,
  periodOf,
  playerReport,
} from "@holdem-knight/core";
import type { ReactNode } from "react";
import {
  blindsChip,
  FilterBar,
  type MenuValue,
  ratioChip,
  shortName,
} from "@/components/FilterBar";
import { NOTE, Result, type ResultGame, ResultNet, TALL } from "@/components/players/ResultBars";
import { CurvePlaceholder, ResultCurve } from "@/components/players/ResultCurve";
import { TextMenu } from "@/components/TextMenu";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { dayOf } from "@/lib/game-day";
import {
  filterRows,
  type IncomeFilter,
  inForce,
  matchesAny,
  matchesFilter,
  ROW_AT_LEAST,
  readChoices,
} from "@/lib/income-filter";
import { periodName } from "@/lib/period-names";
import { useStoredState } from "@/lib/stored-state";

const cardClass = "rounded-2xl border border-line bg-surface";

/** The latest games, however long ago: so many of them. The results open on the last ten. */
const LASTS = { last5: 5, last10: 10 } as const;
type Last = keyof typeof LASTS;
/** The periods offered after them, the nearest only. */
const DATES = ["thisWeek", "lastWeek", "thisMonth", "lastMonth"] as const satisfies PeriodChoice[];
type Dates = (typeof DATES)[number];
type Shown = Last | Dates;
const SHOWN: readonly Shown[] = ["last5", "last10", ...DATES];
const isLast = (shown: Shown): shown is Last => shown in LASTS;

/** What the results show, as they were left. */
interface View {
  readonly period: Shown;
  /** Missing for panda points, or the currency the player last played in */
  readonly currency?: Currency | undefined;
  /** Chip ratios and blinds as `ratioKey` and `blindsKey` give them, any of which a game may have */
  readonly ratio: readonly string[];
  readonly blinds: readonly string[];
  /** Whose games, any of them, where the page offers a choice of hosts (`HostChoice`). Empty for all */
  readonly host: readonly string[];
}

const VIEW_FALLBACK: View = { period: "last10", ratio: [], blinds: [], host: [] };

/**
 * Reads a kept view. A ratio, blinds or host kept as one value, as before several could be chosen,
 * reads as a list of one.
 */
export function parseView(stored: unknown): View | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const { period, currency, ratio, blinds, host } = stored as Record<string, unknown>;
  const kept = SHOWN.find((choice) => choice === period);
  return (
    kept && {
      period: kept,
      currency: CURRENCIES.find((c) => c === currency),
      ratio: readChoices(ratio),
      blinds: readChoices(blinds),
      host: readChoices(host),
    }
  );
}

type Money = (value: Cents, signed?: boolean) => string;

/**
 * The hosts the results can be narrowed to, in the order the Host row lists them, each with its
 * whole name, and whose each game is, as one of their values.
 */
export interface HostChoice<S> {
  readonly values: readonly MenuValue[];
  readonly of: (game: S) => string;
}

/** The games chosen above the page's own cards: the bar's filters, and whose games. */
export interface ResultFilter extends IncomeFilter {
  readonly ratio: readonly string[];
  readonly blinds: readonly string[];
  /** Any of these hosts' games. Empty for every host's */
  readonly host: readonly string[];
}

/**
 * The hosts the Host row offers: those with a game in the currency shown, in the order given. The
 * row shows only with two or more; with fewer it offers none.
 */
export function hostsOffered<S extends { readonly currency: Currency }>(
  hosts: HostChoice<S>,
  games: readonly S[],
  currency: Currency,
): MenuValue[] {
  const offered = hosts.values.filter(({ value }) =>
    games.some((game) => game.currency === currency && hosts.of(game) === value),
  );
  return offered.length >= ROW_AT_LEAST ? offered : [];
}

/**
 * What the bar narrows a player's games to: the hosts lit that are offered, then the ratios and
 * blinds the lit hosts' games in the currency offer, each with the kept values that are offered.
 * In a row lit values are alternatives; rows combine.
 */
export function resultInForce<S extends ResultGame>(
  played: readonly S[],
  view: Pick<View, "ratio" | "blinds" | "host">,
  currency: Currency,
  hosts?: HostChoice<S>,
) {
  const hostValues = hosts ? hostsOffered(hosts, played, currency) : [];
  const host = inForce(view.host, hostValues);
  const hosted =
    hosts && host.length > 0 ? played.filter((s) => matchesAny(host, hosts.of(s))) : played;
  const offered = filterRows(hosted, currency);
  const ratio = inForce(view.ratio, offered.ratios);
  const blinds = inForce(view.blinds, offered.blinds);
  return {
    hostValues,
    host,
    hosted,
    offered,
    ratio,
    blinds,
    narrowed: hosted.filter((s) => matchesFilter(s, { currency, ratio, blinds })),
  };
}

/**
 * A player's results, the same on their page and on 我的's Player face: the bar, which narrows
 * everything under it, the running result, then the single games with their net at the right of
 * the title and one small line of how they went. What follows them (payments, the games) is the
 * page's, narrowed by the same choices.
 */
export function PlayerResults<S extends ResultGame>({
  playerId,
  summaries,
  viewKey,
  curveKey,
  hosts,
  notice,
  children,
}: {
  playerId: string;
  /** Every settled game, the player's among them */
  summaries: readonly S[];
  /** Where the bar's choices and the period are kept */
  viewKey: string;
  /** Where the curve's days and tick are kept while the app is open */
  curveKey: string;
  /**
   * Where given, a Host chip after the divider narrows everything to one host's games, the
   * account's own among them. The currencies stay those of all the games
   */
  hosts?: HostChoice<S> | undefined;
  /** A line under the bar, over the cards */
  notice?: ReactNode;
  /** What the page shows under the results, narrowed as they are */
  children?: (filter: ResultFilter) => ReactNode;
}) {
  const today = dayOf(Date.now());
  const [view, setView] = useStoredState<View>(viewKey, VIEW_FALLBACK, parseView);

  // The currencies the player has games in, in the app's own order. Panda points come up first
  const played = summaries.filter((s) => s.players.some((p) => p.playerId === playerId));
  const currencies = CURRENCIES.filter((c) => played.some((s) => s.currency === c));
  const currency =
    view.currency && currencies.includes(view.currency)
      ? view.currency
      : (currencies.find((c) => c === "CNY") ?? currencies[0] ?? "CNY");
  const { period } = view;
  // A host kept from before that is no longer offered, or has no game in the currency, counts as
  // not lit. The ratios and blinds of the lit hosts' games in the currency are on offer, and those
  // lit count in every card: one whose games have none of them is empty. One kept from before that
  // no game has counts as not lit
  const inForceNow = resultInForce(played, view, currency, hosts);
  const { hostValues, host, hosted, offered, ratio, blinds } = inForceNow;
  const narrowed = inForceNow.narrowed.toSorted((a, b) => b.startedAt - a.startedAt);

  const reportIn = (choice: Dates) =>
    playerReport(narrowed, playerId, currency, periodOf(choice, today));
  const report = isLast(period)
    ? playerReport(narrowed.slice(0, LASTS[period]), playerId, currency)
    : reportIn(period);
  const money: Money = (value, signed = false) =>
    formatGameMoney(value, currency, signed ? "exceptZero" : "auto");
  const playKey = [
    playerId,
    period,
    currency,
    ratio.join("|"),
    blinds.join("|"),
    host.join("|"),
  ].join();
  const change = (next: Partial<View>) => setView({ ...view, currency, ...next });

  return (
    <>
      {/* Over the curve, the result and what the page has under them, which it narrows together */}
      <FilterBar
        announce={t.ui.filterBar.games(narrowed.length)}
        currency={{
          value: currency,
          options: currencies.length > 0 ? currencies : [currency],
          // Another currency has its own ratios and blinds
          onChange: (value) =>
            value !== "all" && change({ currency: value, ratio: [], blinds: [] }),
        }}
        filters={[
          // Whose games come first: the ratios and blinds offered are that host's
          // A long name shows cut short, its whole self read and kept as the title
          ...(hosts
            ? [
                {
                  kind: "choice" as const,
                  label: t.ui.roleSwitch.host,
                  on: host,
                  values: hostValues.map((value) => ({
                    ...value,
                    label: shortName(value.face),
                  })),
                  onChange: (value: readonly string[]) => change({ host: value }),
                },
              ]
            : []),
          blindsChip(offered, blinds, (value) => change({ blinds: value })),
          ratioChip(offered, ratio, currency, (value) => change({ ratio: value })),
        ]}
        onClear={() => change({ ratio: [], blinds: [], host: [] })}
        className="mb-1"
      />
      {notice}

      {played.length > 0 && (
        <ResultCurve
          key={curveKey}
          playerId={playerId}
          memoryKey={curveKey}
          summaries={hosted}
          today={today}
          filter={{ currency, ratio, blinds }}
          redrawKey={host.join("|")}
        />
      )}

      <section className={cn(cardClass, "mt-3 px-4 pt-1 pb-3")}>
        {/* The net drops to a line of its own, at the right, where the line has no room for it */}
        <div className="flex flex-wrap items-center gap-x-2">
          <div className="flex min-h-11 min-w-0 items-center text-sm">
            <span className="shrink-0 text-muted">{t.players.playerPage.result}</span>
            <span className="mx-1.5 text-muted" aria-hidden>
              ·
            </span>
            {/* The latest games first, then each period with the number of games in it */}
            <TextMenu<Shown>
              label={t.me.income.period}
              options={[
                // As many as there are, where that is fewer
                ...(Object.keys(LASTS) as Last[]).map((last) => ({
                  value: last,
                  label: t.players.playerPage.lastGames(
                    Math.min(LASTS[last], narrowed.length) || LASTS[last],
                  ),
                })),
                ...DATES.map((choice) => ({
                  value: choice,
                  label: `${periodName(choice, today)} (${
                    choice === period ? report.games.length : reportIn(choice).games.length
                  })`,
                })),
              ]}
              value={period}
              onChange={(choice) => change({ period: choice })}
              className="font-medium"
            />
          </div>
          <ResultNet result={report.result} money={money} playKey={playKey} />
        </div>
        <Result
          report={report}
          hideGames={isLast(period)}
          money={money}
          playKey={playKey}
          head={false}
        />
      </section>

      {children?.({ currency, ratio, blinds, host })}
    </>
  );
}

/**
 * The results' own structure with nothing in it, while the games are read: the bar's row, the
 * curve card and the single games' card, at their heights, so nothing moves when they arrive.
 */
export function PlayerResultsPlaceholder() {
  return (
    <>
      <div className="mb-1 h-11" aria-hidden />
      <CurvePlaceholder />
      <section className={cn(cardClass, "invisible mt-3 px-4 pt-1 pb-3")} aria-hidden>
        <div className="flex min-h-11 items-center text-sm">{t.players.playerPage.result}</div>
        <p className="text-xs leading-snug">0</p>
        <div className="mt-3" style={{ height: `${TALL + NOTE * 2}rem` }} />
      </section>
    </>
  );
}
