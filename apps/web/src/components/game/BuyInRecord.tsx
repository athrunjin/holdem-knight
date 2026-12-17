import {
  chipsToCents,
  type Game,
  gameRecord,
  type LedgerEvent,
  type PlayerRecordEntry,
} from "@holdem-knight/core";
import { ChevronRight, LogIn, LogOut } from "lucide-react";
import { type ReactNode, useState } from "react";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameAmount } from "@/lib/currency";
import { readerLabel } from "@/lib/reader-label";
import { TONE_CLASS, type Tone } from "@/lib/tone";
import { columnsClass } from "./ResultCards";

/** What happened, in the color it is told apart by. */
export const RECORD_ACTIONS = {
  sit: [t.game.buyInRecord.satDown, "highlight"],
  add: [t.common.rebuy, "win"],
  back: [t.game.buyInRecord.chipsBack, "loss"],
  away: [t.game.buyInRecord.left, "muted"],
  return: [t.common.rejoined, "muted"],
  out: [t.game.buyInRecord.cashOut, "highlight"],
  // A player's time paused and resumed, in the gold of the 暂停 tag; undone ones stay quiet
  pause: [t.game.buyInRecord.paused, "highlight"],
  resume: [t.game.buyInRecord.resumed, "muted"],
  pauseUndo: [t.game.buyInRecord.pauseUndone, "muted"],
  resumeUndo: [t.game.buyInRecord.resumeUndone, "muted"],
} as const satisfies Record<string, readonly [string, Tone]>;

export interface RecordRow {
  readonly id: string;
  readonly action: keyof typeof RECORD_ACTIONS;
  readonly at: number;
  /** The Buy-ins this row moved. */
  readonly moved?: string;
  /** Buy-ins held after the row, where it changes them. */
  readonly total?: string;
}

/** Chips or cash with a mark just left of them: green for what went in, gold for what comes out. */
function Marked({ out, children }: { out?: boolean; children: ReactNode }) {
  const Icon = out ? LogOut : LogIn;
  return (
    <span className="relative inline-block">
      <Icon
        className={cn(
          "absolute top-1/2 right-full mr-0.5 size-3 -translate-y-1/2",
          out ? "text-highlight" : "text-win",
        )}
        aria-hidden
      />
      {children}
    </span>
  );
}

export function timeOf(at: number) {
  const time = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(time.getHours())}:${pad(time.getMinutes())}`;
}

/**
 * One line of the record, in the card's columns. Its day leads it, in the folding arrow's place
 * and width, where it differs from the day of the line before.
 */
function RecordLine({
  row,
  previous,
  chips,
  cash,
  onFold,
  figures = "",
}: {
  row: RecordRow;
  /** The line before, whose day is not repeated. */
  previous: RecordRow | undefined;
  /** Only 带出 has chips and cash. */
  chips?: ReactNode;
  cash?: ReactNode;
  /** Makes the whole line a button that folds the record, whose name says the figures in it. */
  onFold?: (() => void) | undefined;
  figures?: string;
}) {
  const [action, tone] = RECORD_ACTIONS[row.action];
  const day = new Date(row.at).getDate();
  const sameDay = previous !== undefined && day === new Date(previous.at).getDate();
  return (
    <li
      className={cn(columnsClass, "min-h-6", onFold && "cursor-pointer")}
      {...(onFold && {
        role: "button",
        tabIndex: 0,
        "aria-label": readerLabel(
          t.game.buyInRecord.collapseTheBuyInRecord,
          `${action} ${figures}`,
        ),
        onClick: onFold,
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === " ") onFold();
        },
      })}
    >
      <span className="flex items-center whitespace-nowrap">
        <span className="w-6 shrink-0 text-[0.625rem] tracking-tight text-muted">
          {sameDay ? "" : t.game.buyInRecord.dayOfMonth(day)}
        </span>
        <span className="hidden w-9.5 shrink-0 text-muted @[22.5rem]:block">{timeOf(row.at)}</span>
        <span className={cn("font-medium", TONE_CLASS[tone])}>{action}</span>
        {row.moved && <span className="pl-1">{row.moved}</span>}
      </span>
      <span className="text-center">{row.total}</span>
      <span className="text-center">{chips}</span>
      <span className="text-right text-muted @[22.5rem]:invisible">{timeOf(row.at)}</span>
      <span className="text-right whitespace-nowrap">{cash}</span>
    </li>
  );
}

/** The chips a player still at the table is about to take out. */
interface Leaving {
  readonly chips: number;
  readonly at: number;
}

type BuyInRecordProps = {
  game: Pick<Game, "handChips" | "chipRatio" | "currency">;
} & (
  | {
      events: readonly LedgerEvent[];
      playerId: string;
      /** Missing reads their last leave */
      leaving?: Leaving;
    }
  | {
      /** The player's own entries of the game's record, as their copy of the game holds them */
      entries: readonly PlayerRecordEntry[];
    }
);

/** The record's lines about a player's time, which move no Buy-in. */
const PAUSE_KINDS: ReadonlySet<PlayerRecordEntry["kind"]> = new Set([
  "pause",
  "resume",
  "pause_undo",
  "resume_undo",
]);

/** Buy-ins where the game counts them, chips where it does not. */
function countOf(handChips: number | undefined) {
  return (value: number) =>
    handChips === undefined ? value.toLocaleString("zh-CN") : String(value / handChips);
}

/**
 * A player's Buy-in record as plain rows, for the card and for the image of it: each time they sat
 * down, topped up, handed back or stepped away, paused or resumed, what they hold after it, and
 * what they took out.
 */
export function buyInRecordOf(
  game: Pick<Game, "handChips">,
  events: readonly LedgerEvent[],
  playerId: string,
  leaving?: Leaving,
) {
  const entries = gameRecord(events).filter((entry) => entry.playerId === playerId);
  return buyInRecordFrom(game, entries, leaving);
}

/**
 * The same rows made from one player's own entries of the game's record, oldest first: the ones
 * the ledger gives, or the ones a player's copy of the game holds.
 */
export function buyInRecordFrom(
  { handChips }: Pick<Game, "handChips">,
  entries: readonly PlayerRecordEntry[],
  leaving?: Leaving,
) {
  const count = countOf(handChips);
  let held = 0;
  let left = leaving;
  const rows = entries.flatMap((entry, index): RecordRow[] => {
    const { id, kind, chips, occurredAt: at } = entry;
    const moved = count(chips);
    switch (kind) {
      case "buy_in":
        held += chips;
        return [{ id, at, action: "sit", moved, total: count(held) }];
      case "rebuy":
        held += chips;
        return [{ id, at, action: "add", moved, total: count(held) }];
      case "reduce":
      case "remove":
        held -= chips;
        return [{ id, at, action: "back", moved, total: count(held) }];
      case "cash_out":
        // A leave still in effect is what the player took out, which closes the record
        // (a pause's line, written after it by a reversal, does not count as the next)
        if (entries.slice(index + 1).find((next) => !PAUSE_KINDS.has(next.kind))?.kind === "return")
          return [{ id, at, action: "away" }];
        left ??= { chips, at };
        return [];
      case "return":
        return [{ id, at, action: "return" }];
      // Pauses move no Buy-in, so they hold no count
      case "pause":
        return [{ id, at, action: "pause" }];
      case "resume":
        return [{ id, at, action: "resume" }];
      case "pause_undo":
        return [{ id, at, action: "pauseUndo" }];
      case "resume_undo":
        return [{ id, at, action: "resumeUndo" }];
      default:
        // Stack changes and insurance are in the game record, not the Buy-in record
        return [];
    }
  });
  const timesBought = rows.filter((r) => r.action === "sit" || r.action === "add").length;
  return { rows, held, left, timesBought };
}

/**
 * A player's Buy-ins under their row on a settlement card: a folding line with what they bought,
 * a line for each time they sat down, topped up, handed back or stepped away, and what they took
 * out. It sits in the card's columns: Buy-ins under Buy-in, chips under 筹码, cash under 金额.
 *
 * Text starts where a charge's text does, after its box, and what happened starts one time's width
 * further in, so 带入 and 带出 line up with 上桌 and 补码. A card under 22.5rem, on phones
 * narrower than about 400px, has no room for that width before the Buy-in column, so what would
 * fill it moves to the 水上/下 column, which these lines leave empty. The card must be a container.
 * It is drawn from the ledger, or from a player's own entries as their copy of the game has them.
 */
export function BuyInRecord(props: BuyInRecordProps) {
  const { game } = props;
  const { handChips, chipRatio: ratio, currency } = game;
  const count = countOf(handChips);
  const cash = (chips: number) => formatGameAmount(chipsToCents(chips, ratio), currency);
  // From the ledger, or from a player's copy of the game, which reads the same
  const { rows, held, left, timesBought } =
    "entries" in props
      ? buyInRecordFrom(game, props.entries)
      : buyInRecordOf(game, props.events, props.playerId, props.leaving);
  // Folded on arrival, however short the record
  const [open, setOpen] = useState(false);

  // Spaced only while one digit, so two digits still fit the width of a time
  const times = (
    <>
      {t.game.buyInRecord.timesBefore}
      <span className={cn(timesBought < 10 && "px-0.5")}>{timesBought}</span>
      {t.game.buyInRecord.timesAfter}
    </>
  );

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(columnsClass, "min-h-7 w-full text-left text-xs text-muted")}
      >
        <span className="flex items-center whitespace-nowrap">
          <span className="flex w-6 shrink-0">
            <ChevronRight
              className={cn("size-4 transition-transform", open && "rotate-90")}
              aria-hidden
            />
          </span>
          {/* As wide as a line's time whatever it holds, so 带入 starts where 上桌 and 带出 do */}
          <span className="hidden w-9.5 shrink-0 @[22.5rem]:block">{times}</span>
          <span className="font-medium text-win">{t.game.buyInRecord.boughtIn}</span>
        </span>
        <span className="text-center">{handChips === undefined ? "—" : count(held)}</span>
        <span className="text-center">
          <Marked>{held.toLocaleString("zh-CN")}</Marked>
        </span>
        <span className="text-right @[22.5rem]:invisible">{times}</span>
        <span className="text-right whitespace-nowrap">
          <Marked>{cash(held)}</Marked>
        </span>
      </button>
      <ul className="pb-1 text-xs">
        {open &&
          rows.map((row, index) => (
            <RecordLine key={row.id} row={row} previous={rows[index - 1]} />
          ))}
        {/* In view however the record is folded */}
        {left && (
          <RecordLine
            row={{ id: "out", action: "out", at: left.at, total: count(held) }}
            // Folded, the line before it in view is the first of the record
            previous={open ? rows.at(-1) : rows[0]}
            onFold={open ? () => setOpen(false) : undefined}
            figures={[left.chips.toLocaleString("zh-CN"), cash(left.chips)].join(
              t.common.listSeparator,
            )}
            chips={<Marked out>{left.chips.toLocaleString("zh-CN")}</Marked>}
            cash={<Marked out>{cash(left.chips)}</Marked>}
          />
        )}
      </ul>
    </>
  );
}
