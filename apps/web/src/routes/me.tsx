import {
  type Currency,
  cents,
  daysBetween,
  type GameSummary,
  INCOME_ITEMS,
  type IncomeItem,
  type IncomeReport,
  inPeriod,
  ORGANIZER_PLAYER_ID,
  playerResult,
  transferReport,
} from "@holdem-knight/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Settings } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { AssignmentRequests } from "@/components/account/AssignmentRequests";
import { GuestImportCard } from "@/components/account/GuestImportCard";
import { IdentityHeader } from "@/components/account/Identity";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import type { MenuValue } from "@/components/FilterBar";
import { HistorySection } from "@/components/game/HistorySection";
import {
  CollectedBar,
  IncomeRing,
  ITEM_FILLS,
  ITEM_NAMES,
  LOSS_FILL,
  type Money,
  PLAY_MS,
  runningFigure,
} from "@/components/income/IncomeParts";
import { Page } from "@/components/Page";
import { PlayedHistory } from "@/components/players/PlayedHistory";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { PlayerResults, PlayerResultsPlaceholder } from "@/components/players/PlayerResults";
import { RoleSwitch, useRole } from "@/components/RoleSwitch";
import { LATE_DAYS, linesOf } from "@/components/transfers/TransferRows";
import { type MyAssignment, useMyAssignments } from "@/data/assignments";
import { useGames } from "@/data/games";
import { useGuestOffer } from "@/data/guest-import";
import { ownSpaces, usePlayerGames } from "@/data/player-games";
import { usePlayers } from "@/data/players";
import { useSession } from "@/data/session";
import { useGameSummaries } from "@/data/summaries";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { dayOf } from "@/lib/game-day";
import { DEFAULT_HISTORY_VIEW, type HistoryState } from "@/lib/game-history";
import { useHeldAtMost } from "@/lib/held-at-most";
import { blindsKey, filterChoices, ratioKey } from "@/lib/income-filter";
import { useListReturn } from "@/lib/list-return";
import { QuietMotion, useCountUp, usePlaysIn, useQuietArrival } from "@/lib/motion";
import { periodName } from "@/lib/period-names";
import {
  hostNameOf,
  hostNames,
  hostOf,
  OWN_HOST,
  type PlayedGame,
  playedGames,
} from "@/lib/played-games";
import { libraryNameOf } from "@/lib/player-name";
import {
  currencyShown,
  INCOME_ITEMS_KEY,
  INCOME_VIEW_FALLBACK,
  INCOME_VIEW_KEY,
  incomeShown,
  parseIncomeItems,
  parseIncomeView,
  parseTransfersView,
  TRANSFERS_VIEW_FALLBACK,
  TRANSFERS_VIEW_KEY,
} from "@/lib/report-views";
import { useStoredState } from "@/lib/stored-state";

export const Route = createFileRoute("/me")({
  component: MePage,
});

const cardClass = "rounded-2xl border border-line bg-surface";
/** A card that leads somewhere ends in a tail row, with no padding under it */
const linkCard = cn(cardClass, "block px-4 pt-1 pb-0");

/**
 * The last row of a card that is one link: a rule across the card, then what the card leads to,
 * muted, and a chevron at the right. Part of the card's link, not a target of its own.
 */
function TailRow({ children }: { children: ReactNode }) {
  return (
    <span className="mt-1 flex min-h-11 items-center justify-between gap-3 border-t border-line text-sm text-muted">
      <span className="min-w-0 truncate">{children}</span>
      <ChevronRight className="size-4 shrink-0" aria-hidden />
    </span>
  );
}

/**
 * A card's title line, as on 收益 and 转账: a muted name, `·`, then what it is of. With the
 * currency its figures are in, that currency's mark follows, muted: a mark only, not a control.
 */
function TitleLine({ name, of, currency }: { name: string; of: string; currency?: Currency }) {
  return (
    <p className="flex min-h-11 min-w-0 items-center text-sm">
      <span className="shrink-0 text-muted">{name}</span>
      <span className="mx-1.5 text-muted" aria-hidden>
        ·
      </span>
      <span className="truncate font-medium">{of}</span>
      {currency && <CurrencyIcon currency={currency} className="ml-2 size-4.5 text-muted" />}
    </p>
  );
}

const newestOf = (summaries: readonly GameSummary[]) =>
  summaries.reduce((a, b) => (b.startedAt > a.startedAt ? b : a));

/** Stands in for a figure while the summaries are read: about as wide as one usually is */
const FIGURE = "00,000";

/**
 * The income card's own structure with nothing in it, while the summaries are read: its title
 * line, the headline, the ring's row and the collected line, so nothing moves when it arrives.
 */
function IncomePlaceholder({ className }: { className: string }) {
  return (
    <section className={cn(className, "invisible")} aria-hidden>
      <TitleLine name={t.me.income.due} of={FIGURE} />
      <p className="text-4xl font-semibold tracking-tight tabular-nums">{FIGURE}</p>
      <div className="mt-3 flex items-center gap-4">
        <div className="size-24 shrink-0" />
        <ul className="flex min-w-0 flex-1 flex-col gap-1">
          {INCOME_ITEMS.map((item) => (
            <li key={item} className="min-h-6 text-sm" />
          ))}
        </ul>
      </div>
      <div className="mt-3 h-2" />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <p className="flex min-h-11 items-center gap-2 whitespace-nowrap">
          {t.me.income.received} {FIGURE}
        </p>
        <p className="flex min-h-11 items-center gap-2 whitespace-nowrap">
          {t.me.income.unreceived} {FIGURE} · {t.me.income.unreceivedGames(10)}
        </p>
      </div>
      <TailRow>{t.me.income.view}</TailRow>
    </section>
  );
}

/**
 * What 收益 would open on, as this browser keeps it: its period, currency, filters and items, or
 * this month in panda points (else the newest game's currency) with all four kinds where nothing
 * is kept. It reads the kept view and never writes it. The whole card leads to 收益.
 */
function IncomePreview({
  summaries,
  onPlayed,
}: {
  summaries: readonly GameSummary[] | undefined;
  onPlayed: () => void;
}) {
  const [view] = useStoredState(INCOME_VIEW_KEY, INCOME_VIEW_FALLBACK, parseIncomeView);
  const [items] = useStoredState<readonly IncomeItem[]>(
    INCOME_ITEMS_KEY,
    INCOME_ITEMS,
    parseIncomeItems,
  );
  const today = dayOf(Date.now());
  const card = linkCard;

  // While the games are read, the card keeps its height empty
  if (summaries === undefined) return <IncomePlaceholder className={card} />;
  if (summaries.length === 0) {
    return (
      <Link to="/me/income" className={card}>
        <TitleLine name={t.me.income.due} of={periodName(view.period, today)} />
        <p className="pb-2 text-sm text-muted">{t.me.income.noneYet}</p>
        <TailRow>{t.me.income.view}</TailRow>
      </Link>
    );
  }

  const { currency, period, days, ratio, blinds, report } = incomeShown(
    summaries,
    view,
    items,
    today,
  );
  // A ratio or blinds in force, written as 收益's filter writes them, after the period
  const offered = filterChoices(
    summaries.filter((s) => inPeriod(days, s.day)),
    currency,
  );
  const filters = [
    offered.ratios.find(({ value }) => value === ratio)?.chips,
    offered.blinds.find(({ value }) => value === blinds)?.name,
  ].flatMap((part, index) =>
    part === undefined ? [] : [index === 0 ? `${part} : 1` : String(part)],
  );

  return (
    <Link to="/me/income" className={card}>
      <TitleLine
        name={t.me.income.due}
        of={[`${periodName(period, today)} (${report.games.length})`, ...filters].join(" · ")}
        currency={currency}
      />
      <IncomeFigures
        report={report}
        items={items}
        money={(value) => formatGameMoney(value, currency)}
        playKey={[period, currency, ratio, blinds].join()}
        onPlayed={onPlayed}
      />
      <TailRow>{t.me.income.view}</TailRow>
    </Link>
  );
}

/** The total, the ring with the four kinds beside it as plain text, and what is in of it. */
function IncomeFigures({
  report,
  items,
  money,
  playKey,
  onPlayed,
}: {
  report: IncomeReport;
  /** The kinds counted, as 收益 keeps them; one left out is struck out, as there */
  items: readonly IncomeItem[];
  money: Money;
  playKey: string;
  onPlayed: () => void;
}) {
  const { total, byItem, gamesByItem } = report;
  const figure = runningFigure(money);
  const playsIn = usePlaysIn(playKey);
  const totalShown = useCountUp(total, { duration: PLAY_MS, resetKey: playKey });
  // Once it has shown, it is there at once when the role is switched away and back
  useEffect(() => {
    onPlayed();
  }, [onPlayed]);

  return (
    <>
      <p
        className={cn(
          "text-4xl font-semibold tracking-tight tabular-nums",
          total < 0 && "text-loss",
        )}
      >
        {figure(totalShown, total)}
      </p>
      <div className="mt-3 flex items-center gap-4">
        <IncomeRing report={report} items={items} playKey={playKey} size="sm" />
        <ul aria-label={t.me.income.items} className="flex min-w-0 flex-1 flex-col gap-1">
          {INCOME_ITEMS.map((item, index) => {
            const amount = byItem[item];
            // A kind left out, or one none of the games had, is struck out, as on 收益
            const there = items.includes(item) && gamesByItem[item] > 0;
            const fill = amount < 0 ? LOSS_FILL : ITEM_FILLS[item];
            return (
              <li
                key={item + playKey}
                className={cn(
                  "flex min-h-6 items-center gap-1.5 text-sm",
                  playsIn && "animate-settle",
                )}
                style={{ animationDelay: `${150 + index * 200}ms` }}
              >
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    there ? fill.dot : "border border-muted",
                  )}
                  aria-hidden
                />
                <span
                  className={cn("min-w-0 flex-1 truncate", !there && "text-muted line-through")}
                >
                  {ITEM_NAMES[item]}
                </span>
                <span
                  className={cn(
                    "shrink-0 tabular-nums",
                    !there ? "text-muted line-through" : amount < 0 && "text-loss",
                  )}
                >
                  {money(amount)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <CollectedBar report={report} playKey={playKey} money={money} />
    </>
  );
}

/** How many of the people owing the most the card lists */
const SHOWN_PARTIES = 3;

/** What is to come in, large, with how many people owe it beside it, wrapping under it where it must. */
function ToComeLine({ figure, note, gold }: { figure: string; note: string; gold: boolean }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span
        className={cn(
          "shrink-0 text-4xl font-semibold tracking-tight tabular-nums",
          gold && "text-highlight",
        )}
      >
        {figure}
      </span>
      <span className="text-sm whitespace-nowrap text-muted">{note}</span>
    </p>
  );
}

/** What is to go out, on a row of its own, its figure at the card's right edge. */
function ToPayRow({ figure }: { figure: string }) {
  return (
    <p className="flex min-h-11 items-center justify-between gap-3 text-sm">
      <span className="text-muted">{t.me.transfers.toPay}</span>
      <span className="tabular-nums">{figure}</span>
    </p>
  );
}

/**
 * The transfers card's own structure with nothing in it, while the summaries are read: its title
 * line, what is to come in, what is to go out, the rows of the people owing the most and the tail.
 */
function TransfersPlaceholder({ className }: { className: string }) {
  return (
    <section className={cn(className, "invisible")} aria-hidden>
      <TitleLine name={t.me.transfers.title} of={t.me.transfers.open} />
      <ToComeLine
        figure={FIGURE}
        note={`${t.me.transfers.toCome} · ${t.me.transfers.people(10)}`}
        gold={false}
      />
      <ToPayRow figure={FIGURE} />
      {/* The rule and the rows of the people owing the most, 44px each */}
      <div
        className="border-t border-line"
        style={{ height: `calc(${SHOWN_PARTIES * 2.75}rem + 1px)` }}
      />
      <TailRow>{t.me.transfers.view}</TailRow>
    </section>
  );
}

/**
 * The transfers still to make, as 转账 opens on them before anything is chosen: in the newest
 * game's currency, with what is to come in, what is to go out, and the people owing the most.
 * The whole card leads to 转账, so nothing inside it is a target of its own.
 */
function TransfersPreview({ summaries }: { summaries: readonly GameSummary[] | undefined }) {
  const { data: players = [] } = usePlayers();
  // The currency kept on 转账, read and never written; what is made and its period do not apply
  const [view] = useStoredState(TRANSFERS_VIEW_KEY, TRANSFERS_VIEW_FALLBACK, parseTransfersView);
  const card = cn(linkCard, "mt-3");

  if (summaries === undefined) return <TransfersPlaceholder className={card} />;
  if (summaries.length === 0) {
    return (
      <Link to="/me/transfers" className={card}>
        <TitleLine name={t.me.transfers.title} of={t.me.transfers.open} />
        <p className="pb-2 text-sm text-muted">{t.me.transfers.noneYet}</p>
        <TailRow>{t.me.transfers.view}</TailRow>
      </Link>
    );
  }

  const today = dayOf(Date.now());
  const newest = newestOf(summaries);
  // There is at least one game, so there is a currency
  const currency = currencyShown(summaries, view.currency) as Currency;
  const open = transferReport(summaries, { currency, state: "open" });
  const money = (value: number) => formatGameMoney(cents(value), currency);
  const nameOf = libraryNameOf(players, newest);
  const owing = open.parties.filter((party) => party.toOrganizer > 0).length;
  const owed = open.parties.filter((party) => party.net > 0).slice(0, SHOWN_PARTIES);
  const empty = open.parties.length === 0 && open.between.length === 0;
  const lines = linesOf(open);

  return (
    <Link to="/me/transfers" className={card}>
      <TitleLine
        name={t.me.transfers.title}
        of={`${t.me.transfers.open} (${lines})`}
        currency={currency}
      />
      {empty ? (
        <p className="pb-2 text-sm text-muted">{t.me.transfers.noneOpen}</p>
      ) : (
        <>
          <ToComeLine
            figure={money(open.toOrganizer)}
            note={
              owing > 0
                ? `${t.me.transfers.toCome} · ${t.me.transfers.people(owing)}`
                : t.me.transfers.toCome
            }
            gold={open.toOrganizer > 0}
          />
          <ToPayRow figure={money(open.fromOrganizer)} />
          {/* Ruled off from 待付: the people under it are those owing, not what is to be paid */}
          {owed.length > 0 && (
            <ul className="border-t border-line">
              {owed.map((party) => {
                const { name, number } = nameOf(party.partyId);
                const late = daysBetween(party.oldestDay, today) > LATE_DAYS;
                return (
                  <li key={party.partyId} className="flex min-h-11 items-center gap-3">
                    {/* A seat of the game, such as insurance, has no avatar, as on 转账 */}
                    {players.some(({ id }) => id === party.partyId) && (
                      <PlayerAvatar id={party.partyId} name={name} size="sm" />
                    )}
                    {/* The name gives way before the number does */}
                    <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                      <span className="truncate font-medium">{name}</span>
                      {number !== undefined && (
                        <span className="shrink-0 text-xs text-muted tabular-nums">{number}</span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "flex shrink-0 items-baseline gap-1.5",
                        late ? "text-loss" : "text-highlight",
                      )}
                    >
                      {late && <span className="text-xs">{t.me.transfers.overdue}</span>}
                      <span className="font-medium tabular-nums">{money(Math.abs(party.net))}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <TailRow>{lines > 0 ? t.me.transfers.viewAll(lines) : t.me.transfers.view}</TailRow>
    </Link>
  );
}

/** The 牌局 card of the Player face: folded at first, over all its games. */
const ME_HISTORY: HistoryState = {
  open: false,
  view: { ...DEFAULT_HISTORY_VIEW, period: "all" },
};

/**
 * The Player face's own structure with nothing in it, while the games are read: the bar's row,
 * the two cards and the folded 牌局 heading, at their heights.
 */
function PlayerFacePlaceholder() {
  return (
    <>
      <PlayerResultsPlaceholder />
      <section className={cn(cardClass, "invisible mt-3 px-3")} aria-hidden>
        <div className="min-h-11" />
      </section>
    </>
  );
}

/**
 * The host's own results as a player, from their own record, the organizer's seat (ADR 0051),
 * worked in place as on a player's page: the bar, the running result, the single games and the
 * games themselves, which open with a way back to 我的. What they pay or are paid as the host is
 * on the Host face's 转账, so there is no payments card here.
 *
 * Signed in, with records other hosts assigned to the account and it confirmed, their games are
 * listed with its own once they are read (ADR 0058): a Host chip narrows them to one host, and each
 * row says whose game it is. Until they are read it is as without them; where they could not be,
 * a muted line over the cards says that they need a connection.
 */
function PlayerFace({ played, held }: { played: RefObject<boolean>; held: boolean }) {
  const { data: summaries } = useGameSummaries();
  const { data: games } = useGames();
  const { data: assignments } = useMyAssignments();
  const { data: copies } = usePlayerGames();
  const session = useSession();
  const mine = ownSpaces(session.status === "signed-in" ? session.userId : undefined);

  // Until the games are read, and while the page is held, stand-ins keep the cards' places, so
  // nothing moves when they arrive
  if (held || summaries === undefined || games === undefined) return <PlayerFacePlaceholder />;
  // Never one of the account's own spaces, whose copies are other players'
  const confirmed = (assignments ?? []).filter(
    ({ status, spaceId }) => status === "confirmed" && !mine.has(spaceId),
  );
  // Known to be there, and not read: not while they are being read
  const unread = confirmed.length > 0 && copies === null;
  const offline = unread && <p className="mb-2 text-xs text-muted">{t.me.played.offline}</p>;
  const own = summaries.filter((s) => s.players.some((p) => p.playerId === ORGANIZER_PLAYER_ID));
  const all = confirmed.length > 0 && copies ? playedGames(summaries, copies, mine) : undefined;

  if (own.length === 0 && (all === undefined || all.length === 0)) {
    return (
      <>
        {offline}
        <section className={cn(cardClass, "p-4")}>
          <p className="text-sm text-muted">{t.me.playerFace.noSettled}</p>
        </section>
      </>
    );
  }
  if (all !== undefined) {
    return <AllResults games={all} hosts={confirmed} ownGames={own.length} played={played} />;
  }
  return (
    <OwnResults
      summaries={summaries}
      games={games.filter(({ id }) => own.some((s) => s.id === id))}
      played={played}
      notice={offline}
    />
  );
}

/** Comes back to 我的 as it was left, from a game opened there, with nothing playing in again. */
function useQuietReturn(played: RefObject<boolean>) {
  const returning = useListReturn("/me");
  const [before] = useState(() => played.current);
  const quiet = useQuietArrival(returning || before);
  useEffect(() => {
    played.current = true;
  }, [played]);
  return quiet;
}

function OwnResults({
  summaries,
  games,
  played,
  notice,
}: {
  summaries: readonly GameSummary[];
  games: Parameters<typeof HistorySection>[0]["games"];
  played: RefObject<boolean>;
  /** A line over the cards, under the bar */
  notice: ReactNode;
}) {
  // Come back to from a game opened here, or switched away and back, it is as it was left, where
  // it was left, and nothing plays in again
  const quiet = useQuietReturn(played);

  return (
    <QuietMotion value={quiet}>
      <PlayerResults
        playerId={ORGANIZER_PLAYER_ID}
        summaries={summaries}
        viewKey="me.player.view"
        curveKey="me"
        notice={notice}
      >
        {(filter) => (
          // Narrowed by the bar at the top, then by its own
          <div className="mt-3">
            <HistorySection
              games={games}
              title={t.players.playerPage.gamesTitle}
              storageKey="me.history"
              initial={ME_HISTORY}
              playerId={ORGANIZER_PLAYER_ID}
              narrowedTo={filter}
              card
              back="me"
            />
          </div>
        )}
      </PlayerResults>
    </QuietMotion>
  );
}

/**
 * The account's games from every host, its own among them, as one set: the same cards, with a
 * Host chip in the bar and whose game each is on its row in the 牌局 card.
 */
function AllResults({
  games,
  hosts,
  ownGames,
  played,
}: {
  games: readonly PlayedGame[];
  /** The confirmed assignments, oldest first */
  hosts: readonly MyAssignment[];
  ownGames: number;
  played: RefObject<boolean>;
}) {
  const quiet = useQuietReturn(played);
  const names = hostNames(hosts);
  const nameOf = (game: PlayedGame) =>
    game.own ? t.me.played.me : hostNameOf(names, game.spaceId);
  const values: MenuValue[] = [
    // With no game of its own, 我 is there struck out, and cannot be chosen
    {
      value: OWN_HOST,
      label: t.me.played.me,
      face: t.me.played.me,
      ...(ownGames === 0 && { disabled: true }),
    },
    ...hosts.map(({ spaceId }) => {
      const name = hostNameOf(names, spaceId);
      return { value: spaceId, label: name, face: name };
    }),
  ];

  return (
    <QuietMotion value={quiet}>
      <PlayerResults
        playerId={ORGANIZER_PLAYER_ID}
        summaries={games}
        viewKey="me.player.view"
        curveKey="me"
        hosts={{ values, of: hostOf }}
      >
        {({ currency, ratio, blinds, host }) => (
          <div className="mt-3">
            <PlayedHistory
              games={games
                .filter(
                  (game) =>
                    game.currency === currency &&
                    (!ratio || ratioKey(game) === ratio) &&
                    (!blinds || blindsKey(game) === blinds) &&
                    (!host || hostOf(game) === host),
                )
                .map((game) => ({
                  id: game.id,
                  startedAt: game.startedAt,
                  row: {
                    day: game.day,
                    host: nameOf(game),
                    currency: game.currency,
                    chipRatio: game.chipRatio,
                    smallBlindChips: game.smallBlindChips,
                    bigBlindChips: game.bigBlindChips,
                    playedMs: game.playedMs,
                    result: game.players[0] ? playerResult(game.players[0]) : cents(0),
                    opens: game.own
                      ? { own: true, gameId: game.gameId }
                      : { own: false, spaceId: game.spaceId, gameId: game.gameId },
                  },
                }))}
              anyGames={games.length > 0}
              title={t.players.playerPage.gamesTitle}
              storageKey="me.history"
              initial={ME_HISTORY}
            />
          </div>
        )}
      </PlayerResults>
    </QuietMotion>
  );
}

/**
 * The previews of 收益 and 转账. The income card plays in once on arriving at 我的; switched away
 * to the player's face and back, it is there at once.
 */
function HostFace({ played, held }: { played: RefObject<boolean>; held: boolean }) {
  const { data } = useGameSummaries();
  // While the page is held the cards keep their places empty, as while the games are read
  const summaries = held ? undefined : data;
  const [quiet] = useState(() => played.current);

  return (
    <QuietMotion value={quiet}>
      <IncomePreview
        summaries={summaries}
        onPlayed={() => {
          played.current = true;
        }}
      />
      <TransfersPreview summaries={summaries} />
    </QuietMotion>
  );
}

/** How long 我的 waits for the requests addressed to the account before it shows without them */
const REQUESTS_HOLD_MS = 1000;

function MePage() {
  const session = useSession();
  const [role, setRole] = useRole();
  const played = useRef(false);
  const playerPlayed = useRef(false);
  const signedIn = session.status === "signed-in";
  // Read here as well, from the same cache, so what is under the Player face waits for it
  const { data: summaries } = useGameSummaries();
  // And, signed in, whether there are guest records to bring in, so the card arrives with the
  // face. A failed read is no card: it holds the page no longer
  const offer = useGuestOffer();
  // And, signed in, the requests addressed to the account, which stand over the face: held until
  // they are read, the face arrives with them and nothing under them moves. A failed read is no
  // card, and holds the page no longer; nor does a read that hangs, past a second, after which
  // the cards arrive when it answers, as they do once a connection is back
  const requests = useMyAssignments();
  // And, on the Player face, the account's games at other hosts', which come in with it the same
  // way: read once the requests are, so the two holds are one
  const copies = usePlayerGames();
  const requestsHeld = useHeldAtMost(
    signedIn && (requests.isLoading || (role === "player" && copies.isLoading)),
    REQUESTS_HOLD_MS,
  );
  const waiting =
    (role === "player" && summaries === undefined) ||
    (signedIn && offer.isLoading && offer.failureCount === 0) ||
    requestsHeld;
  // Only on arriving: read again later, as after bringing guest records in, nothing goes away
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (!waiting) setArrived(true);
  }, [waiting]);
  const holding = waiting && !arrived;

  return (
    <Page
      title={t.me.title}
      heading={
        <div className="flex items-center justify-between gap-3">
          <IdentityHeader />
          <div className="flex shrink-0 items-center">
            <RoleSwitch role={role} onChange={setRole} />
            {/* Its icon's right edge meets the cards' */}
            <Link
              to="/me/settings"
              aria-label={t.common.settings}
              className="-mr-2.5 grid size-11 shrink-0 place-items-center text-muted"
            >
              <Settings className="size-6" strokeWidth={1.75} aria-hidden />
            </Link>
          </div>
        </div>
      }
    >
      {!holding && signedIn && <AssignmentRequests />}
      {role === "host" ? (
        <HostFace played={played} held={holding} />
      ) : (
        <PlayerFace played={playerPlayed} held={holding} />
      )}
      {!holding && signedIn && <GuestImportCard />}
    </Page>
  );
}
