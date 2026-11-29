import {
  type Cents,
  type ChipRatio,
  type Currency,
  type Game,
  type GameSummary,
  playerResult,
} from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { OwnTag } from "@/components/players/OwnTag";
import { useGameSummaries } from "@/data/summaries";
import { localeTag, t } from "@/i18n";
import { formatSeatTime } from "@/lib/charges";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { hasBadDebt, owesTransfers } from "@/lib/game-history";
import { leaveList } from "@/lib/list-return";
import { ratioText } from "@/lib/played-games";
import { GameOptions } from "./GameOptions";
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

/** A game the account played, at any host's, as its row on 我的's Player face lists it. */
export interface PlayedRow {
  readonly day: string;
  /** Whose game: 我, or the host's name */
  readonly host: string;
  readonly currency: Currency;
  readonly chipRatio: ChipRatio;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  readonly playedMs?: number | undefined;
  /** What the account won or lost in chips, as `playerResult` gives it */
  readonly result: Cents;
  /** A game of the account's own books opens on its settlement; another host's on its own page */
  readonly opens:
    | { readonly own: true; readonly gameId: string }
    | { readonly own: false; readonly spaceId: string; readonly gameId: string };
  /**
   * Listed on 牌局, whose games lead back there: an own game's settlement page to the main view,
   * as it does with nothing said, and another host's page to 牌局. Missing, they lead back to 我的.
   */
  readonly from?: "games";
}

const dayName = (day: string) => {
  const [, month = 1, date = 1] = day.split("-").map(Number);
  return t.me.income.day(month, date);
};

/**
 * The row of a game the account played, at its own table or another host's: the day, whose game
 * in a muted pill, then the blinds, the ratio and the time played on a muted line under them, and
 * at the right what the account won or lost in chips. The whole row opens the game, and the list
 * is come back to where it was left.
 */
function PlayedGameRow({ game, dense = false }: { game: PlayedRow; dense?: boolean }) {
  const { opens } = game;
  const details = [
    `${game.smallBlindChips} / ${game.bigBlindChips}`,
    ratioText(game.chipRatio),
    ...(game.playedMs === undefined ? [] : [formatSeatTime(game.playedMs)]),
  ].join(" · ");
  const body = (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-medium">{dayName(game.day)}</span>
          <OwnTag>{game.host}</OwnTag>
        </span>
        <span className="text-xs text-muted tabular-nums">{details}</span>
      </span>
      <span
        className={cn(
          "shrink-0 text-[15px] font-medium tabular-nums",
          game.result > 0 ? "text-win" : game.result < 0 ? "text-loss" : "text-muted",
        )}
      >
        {formatGameMoney(game.result, game.currency, "exceptZero")}
      </span>
    </>
  );
  // On 牌局, the height of the Host face's rows; in a card on 我的, a little more room round it
  const rowClass = cn(
    "flex items-center justify-between gap-3 rounded-xl px-4",
    dense ? "min-h-[2.875rem] py-px" : "min-h-11 py-1.5",
  );
  return (
    <li className="rounded-xl border border-line bg-surface">
      {opens.own ? (
        <Link
          to="/games/$gameId/settlement"
          params={{ gameId: opens.gameId }}
          search={game.from === "games" ? {} : { from: "me" as const }}
          onClick={leaveList}
          className={rowClass}
        >
          {body}
        </Link>
      ) : (
        <Link
          to="/me/games/$spaceId/$gameId"
          params={{ spaceId: opens.spaceId, gameId: opens.gameId }}
          search={game.from === "games" ? { from: "games" as const } : {}}
          onClick={leaveList}
          className={rowClass}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

/**
 * A game's line in a list, and what a settled game came to for the organizer, before its date.
 * With anything to spell out, that figure is a button with a chevron: a tap opens the parts in a
 * line under the game, and another closes it. A settled game still owed transfers is marked in
 * its top left corner. Opened from the income page, a player's or 我的, its results lead back there.
 * On a player's page, and on 我的's Player face, the figure is that player's own result. Given a
 * game the account played (`played`), it is that game's row of 我的's Player face instead, where
 * games from other hosts are listed with the account's own.
 */
/** A played row is `dense` where it is listed with the Host face's rows, as tall as they are. */
export function GameListRow(props: GameRowProps | { played: PlayedRow; dense?: boolean }) {
  return "played" in props ? (
    <PlayedGameRow game={props.played} dense={props.dense ?? false} />
  ) : (
    <GameRow {...props} />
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
  const [open, setOpen] = useState(false);
  // Still in the page while the parts close up
  const [closing, setClosing] = useState(false);
  const money = (value: Cents) => formatGameMoney(value, game.currency);
  // A gain in green with its plus, a loss in red with its minus
  const figure = revenue && (
    <span
      className={cn(
        "text-[15px] font-medium tabular-nums",
        revenue.total > 0 ? "text-win" : revenue.total < 0 ? "text-loss" : "text-muted",
      )}
    >
      {formatGameMoney(revenue.total, game.currency, "exceptZero")}
    </span>
  );
  const started = (
    <span className="flex flex-col items-end text-sm leading-tight text-muted tabular-nums">
      {STARTED_ON.format(game.createdAt)}
      <span className="text-xs leading-tight">
        {STARTED_WEEKDAY.format(game.createdAt)}·{STARTED_AT.format(game.createdAt)}
      </span>
    </span>
  );

  return (
    <li className="relative rounded-xl border border-line bg-surface">
      {(owed || bad) && (
        // Small, in the corner over the line, the corner turning with the frame's: unsettled
        // first, then bad debts after it, or bad debts alone in its place
        <span className="absolute top-0 left-0 flex overflow-hidden rounded-tl-[0.6875rem] rounded-br-lg text-[9px] leading-[13px] font-medium">
          {owed && (
            <span className="bg-highlight/15 px-1.5 text-highlight">
              {t.gamePages.list.unsettled}
            </span>
          )}
          {bad && <span className="bg-loss/15 px-1.5 text-loss">{t.common.badDebt}</span>}
        </span>
      )}
      <div className="flex min-h-[2.875rem] items-center justify-between gap-3 px-4 py-px">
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
          // The whole frame opens the game, but for the button over it
          className="flex min-w-0 flex-wrap items-baseline gap-x-2 after:absolute after:inset-0 after:rounded-xl"
        >
          <CurrencyIcon currency={game.currency} className="size-4.5 self-center text-muted" />
          <span className="font-medium">
            {game.smallBlindChips} / {game.bigBlindChips}
          </span>
          <GameOptions game={game} />
        </Link>
        <span className="flex shrink-0 items-center gap-2">
          {revenue &&
            (revenue.parts.length === 0 ? (
              figure
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? t.gamePages.list.hideRevenue : t.gamePages.list.showRevenue}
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
          onAnimationEnd={() => setClosing(false)}
          className={cn(
            "flex justify-end gap-2 overflow-hidden px-4",
            closing ? "animate-fold" : "animate-unfold",
          )}
        >
          {/* Unrolls leftward from under the figure, where its right end stays */}
          <ul
            className={cn(
              "flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-0.5 pb-2 text-xs",
              closing ? "animate-roll-up-right" : "animate-unroll-left",
            )}
          >
            {revenue.parts.map(({ key, label, className, amount }) => (
              <li key={key} className="flex items-baseline gap-1 whitespace-nowrap">
                <span className={cn("font-medium", className)}>{label}</span>
                <span className={cn("tabular-nums", amount < 0 && "text-loss")}>
                  {money(amount)}
                </span>
              </li>
            ))}
          </ul>
          {/* As wide as the chevron and the date over it, so the line ends where the figure does */}
          <span className="invisible flex h-0 shrink-0 items-center gap-2" aria-hidden>
            <span className="-ml-1.5 w-4" />
            {started}
          </span>
        </div>
      )}
    </li>
  );
}
