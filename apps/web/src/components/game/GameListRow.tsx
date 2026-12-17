import {
  type Cents,
  type Currency,
  type Game,
  type GameSummary,
  playerResult,
} from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Lock } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { useSetAsideNow } from "@/components/layout/SetAsideNotice";
import { useGameSummaries } from "@/data/summaries";
import { localeTag, t } from "@/i18n";
import { cn } from "@/lib/cn";
import { type Fitted, figureForms, fitFigure, fitRowFigure, type RowFit } from "@/lib/fit-figure";
import type { GameOption } from "@/lib/game-history";
import { hasBadDebt, owesTransfers } from "@/lib/game-history";
import { leaveList } from "@/lib/list-return";
import type { PlayedPart, PlayedRow } from "@/lib/played-games";
import { readerLabel } from "@/lib/reader-label";
import { GameOptionBlock, OPTION_MARKS, optionsOn } from "./GameOptions";
import { revenueOf } from "./revenue";
import { SwipeToDelete } from "./SwipeToDelete";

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
  /** Drawn in place of the word, which is then said to readers only */
  readonly icon?: ReactNode;
}

/** The lock of a game that is read-only on this device (ADR 0061): muted, in the marks' form. */
const LOCK_MARK: RowMark = {
  key: "locked",
  label: t.shell.setAside.lockMark,
  className: "flex h-[13px] items-center bg-muted/15 px-1.5 text-muted",
  icon: <Lock className="size-2.5" strokeWidth={2.25} aria-hidden />,
};

/** What a game's row shows, whichever face lists it. */
interface RowFrameProps {
  readonly currency: Currency;
  readonly smallBlindChips: number;
  readonly bigBlindChips: number;
  /** The options that are on, in their fixed order, named in a small block after the blinds */
  readonly options: readonly GameOption[];
  /** The figure and its parts; missing for a game that has none yet */
  readonly figure?: { readonly total: Cents; readonly parts: readonly RowPart[] } | undefined;
  readonly startedAt: number;
  readonly marks: readonly RowMark[];
  /** The labels of the figure's button, to open the parts and to close them */
  readonly showLabel: string;
  readonly hideLabel: string;
  /** The link that opens the game, given its class and what it holds */
  readonly link: (className: string, children: ReactNode) => ReactNode;
  /** A played game's parts carry their signs; the Host's are written unsigned */
  readonly played?: boolean;
  /**
   * Its figure is still being read: the row holds its place unseen, so the option block takes its
   * form with the figure and is never seen changing it
   */
  readonly pending?: boolean;
  /** The game, where the row can be swiped aside to delete it (牌局's Host face only) */
  readonly deletable?: Game | undefined;
}

/** The figure's type: 15px where it fits, down to 12px where it must. */
const FIGURE = { max: 15, min: 12 } as const;
/** The parts' type: 12px where they fit, down to 10px where they must. */
const PARTS = { max: 12, min: 10 } as const;
/** The gap between two parts, and between a part's name and its amount, in px */
const PART_GAP = 12;
const LABEL_GAP = 4;
/** The row's padding at the left and at the right, in px, which the parts' line keeps too */
const ROW_PADDING = { left: 8, right: 16 } as const;

/** How the parts are fitted, and where they end under the figure, how far it is from the row's end. */
type PartsFit = Fitted & { readonly under?: number };

/** Each of a set of elements' widths, as laid out. */
const widthsOf = (holder: HTMLElement | null) =>
  [...(holder?.children ?? [])].map((child) => child.getBoundingClientRect().width);

/**
 * Runs `measure` now, again whenever `watched` changes size, and once the fonts are in, since a
 * figure is measured in them. Without the means to watch a size, on what it shows only.
 */
function useRefit(watched: RefObject<HTMLElement | null>, measure: () => void, key: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: measures again on what it shows, by its key
  useLayoutEffect(() => {
    const element = watched.current;
    if (!element) return;
    measure();
    let live = true;
    document.fonts?.ready.then(() => live && measure());
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [key]);
}

/** Holds what a measure is hidden in: out of sight, out of a reader's way and out of the layout. */
const MEASURE = "invisible absolute top-0 left-0 size-0 overflow-hidden";

/**
 * The frame of a game's row: the marks in its corner, the link with the currency, blinds and
 * option block, the figure that opens its parts, and the date it started. The figure takes the
 * room the rest leaves and fits it, smaller type first, then without its cents, then shortened;
 * its parts open in one line under it that fits the row the same way.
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
  pending = false,
  deletable,
}: RowFrameProps) {
  const [open, setOpen] = useState(false);
  // Still in the page while the parts close up
  const [closing, setClosing] = useState(false);
  const shown = open || closing;
  const partSign = played ? "exceptZero" : "auto";

  // The figure, fitted to the room the blinds, the options and the date leave it
  const forms = revenue ? figureForms(revenue.total, currency, "exceptZero") : [];
  const roomRef = useRef<HTMLSpanElement>(null);
  const figureRef = useRef<HTMLSpanElement>(null);
  const figureMeasureRef = useRef<HTMLSpanElement>(null);
  // Four option words, which go on one line where the whole figure still fits beside them
  const four = options.length === 4;
  const blockRef = useRef<HTMLSpanElement>(null);
  const blocksMeasureRef = useRef<HTMLSpanElement>(null);
  const [fitted, setFitted] = useState<RowFit>({ form: 0, size: FIGURE.max, inLine: true });
  useRefit(
    roomRef,
    () => {
      const room = roomRef.current;
      const shownFigure = figureRef.current;
      if (!room || !shownFigure) return;
      const holder = shownFigure.parentElement;
      // What stands beside the figure in its button, or in its place where it has none: the
      // chevron and its gap
      const beside =
        holder && holder !== room
          ? holder.getBoundingClientRect().width - shownFigure.getBoundingClientRect().width
          : 0;
      const roomNow = room.getBoundingClientRect().width - beside - 1;
      const widths = widthsOf(figureMeasureRef.current);
      let next: RowFit;
      if (four) {
        // The room with the block in either form, from the room it leaves as it is drawn now
        const shownBlock = blockRef.current?.getBoundingClientRect().width ?? 0;
        const [line = 0, square = 0] = [...(blocksMeasureRef.current?.children ?? [])].map(
          (holder) => holder.firstElementChild?.getBoundingClientRect().width ?? 0,
        );
        next = fitRowFigure(
          widths,
          { line: roomNow + shownBlock - line, square: roomNow + shownBlock - square },
          FIGURE,
        );
      } else {
        next = { ...fitFigure(widths, roomNow, FIGURE), inLine: true };
      }
      setFitted((last) =>
        last.form === next.form && last.size === next.size && last.inLine === next.inLine
          ? last
          : next,
      );
    },
    `${forms.join("|")}/${options.join("|")}`,
  );

  // The parts, each in its forms, fitted all together to one line of the row
  const partForms = (revenue?.parts ?? []).map((part) =>
    figureForms(part.amount, currency, partSign),
  );
  const levels = Math.max(1, ...partForms.map((each) => each.length));
  const lineRef = useRef<HTMLDivElement>(null);
  const partsMeasureRef = useRef<HTMLSpanElement>(null);
  const [partsFit, setPartsFit] = useState<PartsFit>({
    form: 0,
    size: PARTS.max,
  });
  useRefit(
    lineRef,
    () => {
      const line = lineRef.current;
      const room = roomRef.current;
      if (!line || !room) return;
      const count = revenue?.parts.length ?? 0;
      const fixed = PART_GAP * Math.max(0, count - 1) + LABEL_GAP * count;
      const widths = widthsOf(partsMeasureRef.current).map((width) => width - fixed);
      const inner = line.getBoundingClientRect().width - ROW_PADDING.left - ROW_PADDING.right - 1;
      // Ending under the figure where they fit there whole, else across the row
      const figureEnd = figureRef.current?.getBoundingClientRect().right;
      const under =
        figureEnd === undefined
          ? 0
          : line.getBoundingClientRect().right - ROW_PADDING.right - figureEnd;
      const first = widths[0] ?? 0;
      const next: PartsFit =
        under > 0 && first <= inner - under - fixed
          ? { form: 0, size: PARTS.max, under }
          : fitFigure(widths, inner, { ...PARTS, fixed });
      setPartsFit((last) =>
        last.form === next.form && last.size === next.size && last.under === next.under
          ? last
          : next,
      );
    },
    `${shown}|${partForms.map((each) => each.join("|")).join("/")}`,
  );

  // A form shorter than the whole amount is shown, and the whole one is what a reader hears
  const writeOut = (all: readonly string[], form: number) => {
    const text = all[Math.min(form, all.length - 1)] ?? "";
    const whole = all[0] ?? "";
    return text === whole ? (
      text
    ) : (
      <>
        <span className="sr-only">{whole}</span>
        <span aria-hidden>{text}</span>
      </>
    );
  };

  // A gain in green with its plus, a loss in red with its minus
  const figure = revenue && (
    <span
      ref={figureRef}
      style={{ fontSize: `${fitted.size}px` }}
      className={cn(
        "font-medium whitespace-nowrap tabular-nums",
        revenue.total > 0 ? "text-win" : revenue.total < 0 ? "text-loss" : "text-muted",
      )}
    >
      {writeOut(forms, fitted.form)}
    </span>
  );

  const partItems = (form: number) =>
    revenue?.parts.map(({ key, label, className, amount }, index) => (
      <li key={key} className="flex items-baseline gap-1">
        <span className={cn("font-medium", className)}>{label}</span>
        <span className={cn("tabular-nums", amount < 0 && "text-loss")}>
          {writeOut(partForms[index] ?? [], form)}
        </span>
      </li>
    ));

  const frame = "relative rounded-xl border border-line bg-surface";
  const content = (
    <>
      {marks.length > 0 && (
        // Small, in the corner over the line, the corner turning with the frame's: unsettled
        // first, then bad debts after it, or bad debts alone in its place
        <span className="absolute top-0 left-0 flex overflow-hidden rounded-tl-[0.6875rem] rounded-br-lg text-[9px] leading-[13px] font-medium">
          {marks.map(({ key, label, className, icon }) => (
            <span key={key} className={className}>
              {icon === undefined ? (
                label
              ) : (
                <>
                  {icon}
                  <span className="sr-only">{label}</span>
                </>
              )}
            </span>
          ))}
        </span>
      )}
      {four && (
        // The four option words on a line and two by two, to know the room each leaves
        <span ref={blocksMeasureRef} className={MEASURE} aria-hidden>
          <span className="absolute">
            <GameOptionBlock options={options} />
          </span>
          <span className="absolute">
            <GameOptionBlock options={options} inLine={false} />
          </span>
        </span>
      )}
      {revenue && (
        // Each form of the figure at its full size, to know which fits
        <span ref={figureMeasureRef} className={MEASURE} aria-hidden>
          {forms.map((form) => (
            <span
              key={form}
              className="absolute font-medium whitespace-nowrap tabular-nums"
              style={{ fontSize: `${FIGURE.max}px` }}
            >
              {form}
            </span>
          ))}
        </span>
      )}
      <div className="flex min-h-[3.375rem] items-center gap-3 py-px pr-4 pl-2">
        {link(
          // The whole frame opens the game, but for the button over it
          "flex shrink-0 items-center gap-2 whitespace-nowrap after:absolute after:inset-0 after:rounded-xl",
          <>
            <CurrencyIcon currency={currency} className="size-4.5 shrink-0 text-muted" />
            <span className="font-medium">
              {smallBlindChips} / {bigBlindChips}
            </span>
            <GameOptionBlock ref={blockRef} options={options} inLine={fitted.inLine} />
          </>,
        )}
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span ref={roomRef} className="flex min-w-0 flex-1 justify-end">
            {revenue &&
              (revenue.parts.length === 0 ? (
                // The chevron's room kept empty, so every figure of a list ends on one line
                <span className="flex items-center gap-0.5">
                  {figure}
                  <span className="size-4 shrink-0" aria-hidden />
                </span>
              ) : (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={readerLabel(open ? hideLabel : showLabel, forms[0] ?? "")}
                  onClick={() => {
                    setClosing(open);
                    setOpen(!open);
                  }}
                  className="relative z-10 flex min-h-11 items-center gap-0.5"
                >
                  {figure}
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted transition-transform duration-300",
                      open && "rotate-180",
                    )}
                    aria-hidden
                  />
                </button>
              ))}
          </span>
          <span className="flex shrink-0 flex-col items-end text-sm leading-tight text-muted tabular-nums">
            {STARTED_ON.format(startedAt)}
            <span className="text-xs leading-tight">
              {STARTED_WEEKDAY.format(startedAt)}·{STARTED_AT.format(startedAt)}
            </span>
          </span>
        </span>
      </div>
      {revenue && shown && (
        <div
          // With motion turned down the stylesheet cuts these animations short, and they still end:
          // switching them off here instead would leave the line waiting for an end that never comes
          onAnimationEnd={(event) => {
            // The parts are gone once their own fold ends, and not before
            if (event.target === event.currentTarget) setClosing(false);
          }}
          className={cn(
            "grid overflow-hidden",
            closing ? "animate-fold-rows" : "animate-unfold-rows",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div ref={lineRef} className="relative flex h-6 justify-end pr-4 pl-2">
              {/* Each form of the parts in one line at their full size, to know which fits */}
              <span ref={partsMeasureRef} className={MEASURE} aria-hidden>
                {Array.from({ length: levels }, (_, form) => (
                  <ul
                    // biome-ignore lint/suspicious/noArrayIndexKey: one measure per form, in order
                    key={form}
                    className="absolute flex gap-x-3 leading-4 whitespace-nowrap"
                    style={{ fontSize: `${PARTS.max}px` }}
                  >
                    {revenue.parts.map(({ key, label }, index) => (
                      <li key={key} className="flex items-baseline gap-1">
                        <span className="font-medium">{label}</span>
                        <span className="tabular-nums">
                          {partForms[index]?.[Math.min(form, (partForms[index]?.length ?? 1) - 1)]}
                        </span>
                      </li>
                    ))}
                  </ul>
                ))}
              </span>
              {/* Unrolls leftward from its right end, under the figure where it fits there */}
              <ul
                style={{ fontSize: `${partsFit.size}px` }}
                className={cn(
                  "flex min-w-0 gap-x-3 leading-4 whitespace-nowrap",
                  closing ? "animate-roll-up-right" : "animate-unroll-left",
                )}
              >
                {partItems(partsFit.form)}
              </ul>
              {partsFit.under !== undefined && (
                <span className="shrink-0" style={{ width: `${partsFit.under}px` }} aria-hidden />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );

  // Where it can be deleted, the row is what moves aside, in an item that holds it and its step
  return deletable ? (
    <SwipeToDelete game={deletable} className={cn(pending && "invisible")}>
      <div className={frame}>{content}</div>
    </SwipeToDelete>
  ) : (
    <li className={cn(frame, pending && "invisible")}>{content}</li>
  );
}

/** How each part of a played game's figure is named, and its color, as the Host row names them. */
const PLAYED_PARTS: Record<PlayedPart["key"], { label: string; className: string }> = {
  play: { label: t.gamePages.list.chips, className: "text-muted" },
  shared: { label: t.gamePages.list.shared, className: "text-muted" },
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
      options={game.options}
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
  /** Swiped aside, it can be deleted: only on 牌局's Host face, within its list's deletion */
  deletable?: boolean;
}

function GameRow({ game, fromIncome = false, playerId, back, deletable = false }: GameRowProps) {
  const { data: summaries, isPending } = useGameSummaries();
  // Only a settled game has one. A deleted game's goes with it, while its row is still leaving:
  // the row keeps the one it had, so its figure stays until it is gone
  const found = summaries?.find(({ id }) => id === game.id);
  const kept = useRef(found);
  if (found) kept.current = found;
  const summary = deletable ? (found ?? kept.current) : found;
  const owed = owesTransfers(game, summary);
  const bad = hasBadDebt(summary);
  const revenue =
    summary && (playerId === undefined ? revenueOf(summary) : playerFigureOf(summary, playerId));
  // A game holding records from a newer version is read-only here: marked, and not swiped aside
  const locked = useSetAsideNow().locked.has(game.id);
  const marks: RowMark[] = [
    ...(locked ? [LOCK_MARK] : []),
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
      options={optionsOn(game)}
      figure={revenue}
      startedAt={game.createdAt}
      marks={marks}
      showLabel={t.gamePages.list.showRevenue}
      hideLabel={t.gamePages.list.hideRevenue}
      pending={isPending && game.status === "settled"}
      deletable={deletable && !locked ? game : undefined}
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
