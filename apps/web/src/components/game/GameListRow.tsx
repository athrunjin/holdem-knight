import {
  type Cents,
  type Currency,
  type Game,
  type GameSummary,
  playerResult,
} from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { useGameSummaries } from "@/data/summaries";
import { localeTag, t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { hasBadDebt, owesTransfers } from "@/lib/game-history";
import { leaveList } from "@/lib/list-return";
import type { PlayedPart, PlayedRow } from "@/lib/played-games";
import { GameOptions, OPTION_MARKS } from "./GameOptions";
import { revenueOf } from "./revenue";

/** The day a game started, as 26/7/21 */
const STARTED_ON = new Intl.DateTimeFormat(localeTag, {
  year: "2-digit",
  month: "numeric",
  day: "numeric",
});

/** Its day of the week, as 周六 */
const STARTED_WEEKDAY = new Intl.DateTimeFormat(localeTag, { weekday: "short" });

/** The time it started, as 21:05 */
const STARTED_AT = new Intl.DateTimeFormat(localeTag, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * What a settled game came to for one of its players: what they won or lost in chips. A share of
 * a difference split is no part of that, and is the one thing spelled out under it.
 */
function playerFigureOf(summary: GameSummary, playerId: string) {
  const row = summary.players.find((player) => player.playerId === playerId);
  if (!row) return undefined;
  const part = (key: string, label: string, amount: Cents) => ({
    key,
    label,
    className: "text-muted",
    amount,
  });
  return {
    total: playerResult(row),
    parts: row.share === 0 ? [] : [part("shared", t.gamePages.list.shared, row.share)],
  };
}

/**
 * A game's line in a list, and what a settled game came to for the organizer, before its date.
 * With anything to spell out, that figure is a button with a chevron: a tap opens the parts in a
 * line under the game, and another closes it. A settled game still owed transfers is marked in
 * its top left corner. Opened from the income page, a player's or 我的, its results lead back there.
 * On a player's page, and on 我的's Player face, the figure is that player's own result. Given a
 * game the account played (`played`), it is the same row drawn from that game: what it came to
 * for the account, spelled out in its parts, and marked where a transfer of theirs is still open.
 */
export function GameListRow(props: GameRowProps | { played: PlayedRow }) {
  return "played" in props ? <PlayedGameRow game={props.played} /> : <GameRow {...props} />;
}

/** A part of a row's figure, spelled out in the line under it. */
interface RowPart {
  readonly key: string;
  readonly label: string;
  readonly className: string;
  readonly amount: Cents;
}

/** The 未结清 mark, whose form and colors the played row's marks take too. */
const UNSETTLED_MARK = "bg-highlight/15 px-1.5 text-highlight";

/** A word in the row's top left corner, and its colors. */
interface RowMark {
  readonly key: string;
  readonly label: string;
  readonly className: string;
}

/** What a game's row shows, whichever face lists it. */
interface RowFrameProps {
  readonly currency: Currency;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  /** The game's option words, after the blinds */
  readonly options: ReactNode;
  /** The figure and its parts; missing for a game that has none yet */
  readonly figure?: { readonly total: Cents; readonly parts: readonly RowPart[] } | undefined;
  readonly startedAt: number;
  readonly marks: readonly RowMark[];
  /** The labels of the figure's button, to open the parts and to close them */
  readonly showLabel: string;
  readonly hideLabel: string;
  /** The link that opens the game, given its class and what it holds */
  readonly link: (className: string, children: ReactNode) => ReactNode;
  /**
   * A played game's parts: each with its sign, and as many lines as they need, opening to their
   * height. The Host's fit one line, unsigned, and open as they always have
   */
  readonly played?: boolean;
}

/**
 * The frame of a game's row: the marks in its corner, the link with the currency, blinds and
 * options, the figure that opens its parts, and the date it started.
 */
function GameRowFrame({
  currency,
  smallBlindChips,
  bigBlindChips,
  options,
  figure: revenue,
  startedAt,
  marks,
  showLabel,
  hideLabel,
  link,
  played = false,
}: RowFrameProps) {
  const [open, setOpen] = useState(false);
  // Still in the page while the parts close up
  const [closing, setClosing] = useState(false);
  const money = (value: Cents) =>
    played ? formatGameMoney(value, currency, "exceptZero") : formatGameMoney(value, currency);
  // A gain in green with its plus, a loss in red with its minus
  const figure = revenue && (
    <span
      className={cn(
        "text-[15px] font-medium tabular-nums",
        revenue.total > 0 ? "text-win" : revenue.total < 0 ? "text-loss" : "text-muted",
      )}
    >
      {formatGameMoney(revenue.total, currency, "exceptZero")}
    </span>
  );
  const started = (
    <span className="flex flex-col items-end text-sm leading-tight text-muted tabular-nums">
      {STARTED_ON.format(startedAt)}
      <span className="text-xs leading-tight">
        {STARTED_WEEKDAY.format(startedAt)}·{STARTED_AT.format(startedAt)}
      </span>
    </span>
  );

  const parts = revenue && (
    <>
      {/* Unrolls leftward from under the figure, where its right end stays */}
      <ul
        className={cn(
          "flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-0.5 pb-2 text-xs",
          // A played row's parts stay unrolled while their rows fold them away
          closing && !played ? "animate-roll-up-right" : "animate-unroll-left",
        )}
      >
        {revenue.parts.map(({ key, label, className, amount }) => (
          <li key={key} className="flex items-baseline gap-1 whitespace-nowrap">
            <span className={cn("font-medium", className)}>{label}</span>
            <span className={cn("tabular-nums", amount < 0 && "text-loss")}>{money(amount)}</span>
          </li>
        ))}
      </ul>
      {/* As wide as the chevron and the date over it, so the line ends where the figure does */}
      <span className="invisible flex h-0 shrink-0 items-center gap-2" aria-hidden>
        <span className="-ml-1.5 w-4" />
        {started}
      </span>
    </>
  );

  return (
    <li className="relative rounded-xl border border-line bg-surface">
      {marks.length > 0 && (
        // Small, in the corner over the line, the corner turning with the frame's: unsettled
        // first, then bad debts after it, or bad debts alone in its place
        <span className="absolute top-0 left-0 flex overflow-hidden rounded-tl-[0.6875rem] rounded-br-lg text-[9px] leading-[13px] font-medium">
          {marks.map(({ key, label, className }) => (
            <span key={key} className={className}>
              {label}
            </span>
          ))}
        </span>
      )}
      <div className="flex min-h-[2.875rem] items-center justify-between gap-3 px-4 py-px">
        {link(
          // The whole frame opens the game, but for the button over it
          "flex min-w-0 flex-wrap items-baseline gap-x-2 after:absolute after:inset-0 after:rounded-xl",
          <>
            <CurrencyIcon currency={currency} className="size-4.5 self-center text-muted" />
            <span className="font-medium">
              {smallBlindChips} / {bigBlindChips}
            </span>
            {options}
          </>,
        )}
        <span className="flex shrink-0 items-center gap-2">
          {revenue &&
            (revenue.parts.length === 0 ? (
              figure
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? hideLabel : showLabel}
                onClick={() => {
                  setClosing(open);
                  setOpen(!open);
                }}
                className="relative z-10 flex min-h-11 items-center gap-0.5"
              >
                {figure}
                <ChevronDown
                  className={cn(
                    "size-4 text-muted transition-transform duration-300",
                    open && "rotate-180",
                  )}
                  aria-hidden
                />
              </button>
            ))}
          {started}
        </span>
      </div>
      {revenue && (open || closing) && (
        <div
          // With motion turned down the stylesheet cuts these animations short, and they still end:
          // switching them off here instead would leave the line waiting for an end that never comes
          onAnimationEnd={(event) => {
            // A played row's parts are gone once their own fold ends, and not before
            if (!played || event.target === event.currentTarget) setClosing(false);
          }}
          className={cn(
            played
              ? cn("grid overflow-hidden", closing ? "animate-fold-rows" : "animate-unfold-rows")
              : cn(
                  "flex justify-end gap-2 overflow-hidden px-4",
                  closing ? "animate-fold" : "animate-unfold",
                ),
          )}
        >
          {played ? (
            <div className="flex min-h-0 justify-end gap-2 overflow-hidden px-4">{parts}</div>
          ) : (
            parts
          )}
        </div>
      )}
    </li>
  );
}

/** How each part of a played game's figure is named, and its color, as the Host row names them. */
const PLAYED_PARTS: Record<PlayedPart["key"], { label: string; className: string }> = {
  play: { label: t.gamePages.list.fromPlay, className: "text-muted" },
  shared: { label: t.gamePages.list.shared, className: "text-muted" },
  insurance: OPTION_MARKS.insurance,
  wage: OPTION_MARKS.wage,
  tableFee: OPTION_MARKS.tableFee,
};

/**
 * The row of a game the account played, at its own table or another host's: the Host face's row,
 * with what the game came to for the account as its figure, spelled out in its parts, and in its
 * corner 待交付 and 待收款 for its transfers still open. The whole row opens the game: an own one
 * on its settlement page, another host's on its own page, and the list is come back to where it
 * was left.
 */
function PlayedGameRow({ game }: { game: PlayedRow }) {
  const { opens } = game;
  const marks: RowMark[] = [
    ...(game.open.pay
      ? [{ key: "pay", label: t.gamePages.list.toPay, className: UNSETTLED_MARK }]
      : []),
    ...(game.open.receive
      ? [{ key: "receive", label: t.gamePages.list.toReceive, className: UNSETTLED_MARK }]
      : []),
  ];
  return (
    <GameRowFrame
      currency={game.currency}
      smallBlindChips={game.smallBlindChips}
      bigBlindChips={game.bigBlindChips}
      options={game.options.map((option) => (
        <span key={option} className={cn("text-xs font-medium", OPTION_MARKS[option].className)}>
          {OPTION_MARKS[option].label}
        </span>
      ))}
      figure={{
        total: game.total,
        parts: game.parts.map(({ key, amount }) => ({ key, amount, ...PLAYED_PARTS[key] })),
      }}
      startedAt={game.startedAt}
      marks={marks}
      showLabel={t.gamePages.list.showParts}
      hideLabel={t.gamePages.list.hideParts}
      played
      link={(className, children) =>
        opens.own ? (
          <Link
            to="/games/$gameId/settlement"
            params={{ gameId: opens.gameId }}
            search={game.from === "games" ? {} : { from: "me" as const }}
            onClick={leaveList}
            className={className}
          >
            {children}
          </Link>
        ) : (
          <Link
            to="/me/games/$spaceId/$gameId"
            params={{ spaceId: opens.spaceId, gameId: opens.gameId }}
            search={game.from === "games" ? { from: "games" as const } : {}}
            onClick={leaveList}
            className={className}
          >
            {children}
          </Link>
        )
      }
    />
  );
}

interface GameRowProps {
  game: Game;
  fromIncome?: boolean;
  /** Shows this player's result in place of the organizer's */
  playerId?: string;
  /** Opened from 我的, the game leads back there in place of the player's page */
  back?: "me" | undefined;
}

function GameRow({ game, fromIncome = false, playerId, back }: GameRowProps) {
  const { data: summaries } = useGameSummaries();
  // Only a settled game has one
  const summary = summaries?.find(({ id }) => id === game.id);
  const owed = owesTransfers(game, summary);
  const bad = hasBadDebt(summary);
  const revenue =
    summary && (playerId === undefined ? revenueOf(summary) : playerFigureOf(summary, playerId));
  const marks: RowMark[] = [
    ...(owed
      ? [{ key: "owed", label: t.gamePages.list.unsettled, className: UNSETTLED_MARK }]
      : []),
    ...(bad
      ? [{ key: "bad", label: t.common.badDebt, className: "bg-loss/15 px-1.5 text-loss" }]
      : []),
  ];

  return (
    <GameRowFrame
      currency={game.currency}
      smallBlindChips={game.smallBlindChips}
      bigBlindChips={game.bigBlindChips}
      options={<GameOptions game={game} />}
      figure={revenue}
      startedAt={game.createdAt}
      marks={marks}
      showLabel={t.gamePages.list.showRevenue}
      hideLabel={t.gamePages.list.hideRevenue}
      link={(className, children) => (
        <Link
          // Only a game at the table opens on its table. The rest open on their results
          to={game.status === "open" ? "/games/$gameId" : "/games/$gameId/settlement"}
          params={{ gameId: game.id }}
          {...(fromIncome && { search: { from: "income" as const } })}
          {...(back === "me"
            ? { search: { from: "me" as const } }
            : playerId !== undefined && { search: { from: "player" as const, player: playerId } })}
          // The list is come back to where it was left
          onClick={leaveList}
          className={className}
        >
          {children}
        </Link>
      )}
    />
  );
}
