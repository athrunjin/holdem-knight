import { type Cents, type Currency, cents } from "@holdem-knight/core";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  ChevronRight,
  HandCoins,
  Pause,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { MiniSwitch } from "@/components/MiniSwitch";
import { RollingNumber } from "@/components/RollingNumber";
import { t } from "@/i18n";
import { type CardSort, DEFAULT_SORT, nextSort, type SortKey, sortCards } from "@/lib/card-sort";
import { breakable, formatSignedChips, netColor } from "@/lib/chips";
import { cn } from "@/lib/cn";
import { formatGameAmount } from "@/lib/currency";

/**
 * Shared by the column titles and every row under them, so all amounts share one right edge.
 * The columns give the name all the room they can: Buy-ins have two digits, and chips, the win or
 * loss and the amount have exactly six, where a card's row of figures touch. Five are close and
 * four sit easily. Longer figures wrap in a card's first row, as a long name does.
 * Buy-ins and chips are centered, and the win or loss and the amount end at the right. On screens
 * from 24rem wide the Buy-in column's cell, the second of a row that has more, keeps clear of the
 * chips by two digits' width. Narrower phones have no room to spare for that.
 */
export const columnsClass =
  "grid grid-cols-[minmax(0,1fr)_2.25rem_3.25rem_3.8125rem_6.1875rem] items-center tabular-nums min-[24rem]:grid-cols-[minmax(0,1fr)_3.125rem_3.25rem_3.8125rem_6.1875rem] min-[24rem]:[&>:nth-child(2):not(:last-child)]:pr-3.5";
/** A name in a card's first row: two lines before it is cut short. */
export const nameClass = "line-clamp-2 leading-tight [overflow-wrap:anywhere]";
/** A figure in a card's first row, which wraps sooner than run into the next column. */
export const figureClass = "leading-tight [overflow-wrap:anywhere]";
/**
 * A switch or button in the heading over a group of cards. The column titles that sort come right
 * under it, and their tap targets reach up over its lower end, so its own reaches up into the space
 * above.
 */
export const headingTargetClass =
  "relative after:absolute after:inset-x-0 after:-top-3 after:bottom-0";
/** The text of a detail line or the total, across the first four columns. */
export const labelClass = "col-span-4 flex min-w-0 items-center gap-2";

/** One adjustment under a person's name: a charge, insurance, or a share of a difference. */
export interface ResultLine {
  readonly key: string;
  readonly label: string;
  /** Missing shows a dash, for a charge that does not apply, or nothing on a line switched off. */
  readonly amount?: Cents;
  /** Charges are muted, other adjustments use the highlight color. */
  readonly tone: "charge" | "adjustment";
  /** Lines in the same group add up to one item when the card is collapsed. */
  readonly group?: SummaryGroup;
  /** Text only, with no amount: how the lines after it were worked out. */
  readonly note?: boolean;
  /** A charge the organizer can let the player off, or a seat that can take a share. */
  readonly waiver?: {
    readonly waived: boolean;
    readonly disabled: boolean;
    /** Shown as locked, though a tap still reaches `onChange`, which can say why. */
    readonly locked?: boolean;
    readonly onChange: (waived: boolean) => void;
  };
}

/** The items a collapsed card lists, left to right. */
const SUMMARY_GROUPS = [
  t.game.resultCards.difference,
  t.game.resultCards.share,
  t.common.insurance,
  t.common.dealerWage,
  t.common.timeCharge,
] as const;
type SummaryGroup = (typeof SUMMARY_GROUPS)[number];

export interface ResultCard {
  readonly id: string;
  readonly name: string;
  /**
   * The end of `name` that tells a namesake apart in the game (`_1`), kept in view when the rest of
   * the name is cut short. Missing for a name without one.
   */
  readonly nameSuffix?: string;
  /** Initials of the name, for ordering by name. Missing orders by the name itself */
  readonly initials?: string;
  readonly hands: string;
  readonly chips: string;
  /** The name in gray, for an organizer who has left the table */
  readonly dimmed?: boolean;
  /**
   * A small gold word after the name, read with it: 暂停 for a player whose time is paused. Missing
   * for none.
   */
  readonly tag?: string;
  /** Missing for an organizer who is not playing, which shows a dash. */
  readonly netChips?: number;
  /** The result from the chips, before the lines. Missing shows a dash. */
  readonly base?: Cents;
  /** The person's Buy-in record, over the lines. Missing for an organizer who is not playing. */
  readonly record?: ReactNode;
  /**
   * Rows under the first one that stay in view however the card is folded: the insurance and rake
   * seats.
   */
  readonly pinned?: ReactNode;
  readonly lines: readonly ResultLine[];
  readonly total: Cents;
  /** Whether the card folds to one row with a summary line. */
  readonly collapsible?: boolean;
  /**
   * Tappable figures in place of `hands` and `chips`, on the game page. With either, the first row
   * is no longer one button: the name, the win or loss and the amount each fold the card.
   */
  readonly handsCell?: ReactNode;
  readonly chipsCell?: ReactNode;
  /** A button on the 合计 line, before the amount. */
  readonly action?: ReactNode;
}

function TotalChip({ total, currency }: { total: Cents; currency: Currency }) {
  return (
    <span
      className={cn(
        "inline-block rounded-md px-1 py-0.5 font-semibold",
        netColor(total),
        total > 0 ? "bg-win/15" : total < 0 ? "bg-loss/15" : "bg-muted/15",
      )}
    >
      {breakable(formatGameAmount(total, currency, "exceptZero"))}
    </span>
  );
}

/** The total under a card's lines, with an action for whoever the card is about before the amount. */
export function TotalLine({
  total,
  currency,
  action,
}: {
  total: Cents;
  currency: Currency;
  action?: ReactNode;
}) {
  return (
    <div className={cn(columnsClass, "min-h-11 border-t border-accent")}>
      <span className={cn(labelClass, "justify-between font-semibold")}>
        {t.game.resultCards.total}
        {action}
      </span>
      <span className="text-right whitespace-nowrap">
        <TotalChip total={total} currency={currency} />
      </span>
    </div>
  );
}

/** A column title that orders the cards under it, with a small mark of how. */
function SortTitle({
  label,
  column,
  sort,
  onSort,
  className,
}: {
  label: string;
  column: SortKey;
  sort: CardSort;
  onSort: (column: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === column;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  const order = active
    ? sort.dir === "asc"
      ? t.game.resultCards.ascending
      : t.game.resultCards.descending
    : "";
  return (
    // The row is short, so the tap target reaches past it: 12px up under the heading and 8px down to
    // the first card. That is 36px, as much as the switch over it and the card under it leave
    <button
      type="button"
      aria-label={t.game.resultCards.sortBy(label, order)}
      onClick={() => onSort(column)}
      className={cn(
        "relative z-[1] flex items-center gap-0.5 after:absolute after:-inset-x-1.5 after:-top-3 after:-bottom-2",
        className,
      )}
    >
      {label}
      <Icon className={cn("size-3 shrink-0", active && "text-highlight")} aria-hidden />
    </button>
  );
}

/**
 * The titles over a group of cards, in the cards' columns. Given an order, the name, the win or
 * loss and the amount each take a tap to order the cards by them.
 */
export function ColumnTitles({
  first,
  firstNote,
  sort,
  onSort,
}: {
  first: string;
  /** Small text after the first title, such as (已下桌) */
  firstNote?: string | undefined;
  sort?: CardSort;
  onSort?: (column: SortKey) => void;
}) {
  if (!sort || !onSort) {
    return (
      <div className={cn(columnsClass, "px-2 text-xs text-muted")}>
        <span className="leading-tight">
          {first}
          {firstNote && <span className="text-[0.625rem]"> {firstNote}</span>}
        </span>
        <span className="text-center">Buy-in</span>
        <span className="text-center">{t.common.chips}</span>
        <span className="text-right">{t.game.resultCards.net}</span>
        <span className="text-right">{t.common.amount}</span>
      </div>
    );
  }
  const by = { sort, onSort };
  return (
    <div className={cn(columnsClass, "px-2 text-xs text-muted")}>
      <SortTitle label={first} column="name" {...by} />
      <span className="text-center">Buy-in</span>
      <span className="text-center">{t.common.chips}</span>
      <SortTitle label={t.game.resultCards.net} column="net" className="justify-self-end" {...by} />
      <SortTitle label={t.common.amount} column="amount" className="justify-self-end" {...by} />
    </div>
  );
}

/** Cards in the order chosen above them. */
export function sortResultCards(cards: readonly ResultCard[], sort: CardSort) {
  return sortCards(cards, sort, (card) => ({
    name: card.name,
    initials: card.initials ?? card.name,
    net: card.netChips,
    amount: card.base,
  }));
}

/**
 * The insurance seat's name on the organizer's card, on the game page and the settlement page
 * alike. It starts where the organizer's ID does, past the arrow that folds the card: that card
 * always has lines, so it always has the arrow.
 */
export const insuranceNameClass = "flex min-w-0 items-center gap-0.5 pl-3 text-highlight";

export function InsuranceName() {
  return (
    <>
      <Calculator className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{t.common.insurance}</span>
    </>
  );
}

/**
 * The insurance seat on the organizer's card, as the game page shows it: its own row in the card's
 * columns, in the highlight color. Here it is only read, so its name leads nowhere.
 */
export function InsuranceRow({
  hands,
  chips,
  netChips,
  amount,
  currency,
}: {
  hands: string;
  chips: string;
  netChips: number;
  amount: Cents;
  currency: Currency;
}) {
  return (
    <div className={cn(columnsClass, "min-h-11 text-xs")}>
      <span className={insuranceNameClass}>
        <InsuranceName />
      </span>
      <span className="text-center">{hands}</span>
      <span className={cn(figureClass, "text-center")}>{breakable(chips)}</span>
      <span className={cn(figureClass, "text-right", netColor(netChips))}>
        {breakable(formatSignedChips(netChips))}
      </span>
      <span className="text-right whitespace-nowrap text-highlight">
        {formatGameAmount(amount, currency, amount === 0 ? "auto" : "exceptZero")}
      </span>
    </div>
  );
}

/**
 * The rake seat's name on the organizer's card, under the insurance seat's and in the green of the
 * charges the organizer receives.
 */
export const rakeNameClass = "flex min-w-0 items-center gap-0.5 pl-3 text-win";

export function RakeName() {
  return (
    <>
      <HandCoins className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{t.common.rake}</span>
    </>
  );
}

/**
 * The rake seat's cells after its name: no Buy-in, the rake in chips, the same as a win, and what
 * it comes to. All in green, as the rake is the organizer's.
 */
export function RakeCells({
  chips,
  amount,
  currency,
}: {
  chips: number;
  amount: Cents;
  currency: Currency;
}) {
  return (
    <>
      <span aria-hidden />
      {/* Rolls when the rake changes, as it does in the rake dialog */}
      <span className={cn(figureClass, "text-center")}>
        <RollingNumber value={chips} />
      </span>
      <span className={cn(figureClass, "text-right text-win")}>
        {breakable(formatSignedChips(chips))}
      </span>
      <span className="text-right whitespace-nowrap text-win">
        {formatGameAmount(amount, currency, amount === 0 ? "auto" : "exceptZero")}
      </span>
    </>
  );
}

/** The rake seat on the organizer's card, to read only, as the settlement page shows it. */
export function RakeRow(props: { chips: number; amount: Cents; currency: Currency }) {
  return (
    <div className={cn(columnsClass, "min-h-11 text-xs")}>
      <span className={rakeNameClass}>
        <RakeName />
      </span>
      <RakeCells {...props} />
    </div>
  );
}

/** One line under a card's row, with a box to waive it where it is a charge the organizer can drop. */
export function Line({ line, currency }: { line: ResultLine; currency: Currency }) {
  const { label, amount, tone, waiver } = line;
  if (line.note) {
    return <p className="flex min-h-6 items-center pl-6 text-xs text-muted">{label}</p>;
  }
  const off = waiver?.waived === true;
  const text = off
    ? "text-muted line-through"
    : tone === "charge"
      ? "text-muted"
      : "text-highlight";
  // A line switched off with nothing to show leaves its figures blank rather than a dash
  const value =
    amount === undefined
      ? off
        ? ""
        : "—"
      : formatGameAmount(amount, currency, amount === 0 ? "auto" : "exceptZero");
  const figures = <span className={cn("text-right whitespace-nowrap", text)}>{value}</span>;

  if (!waiver) {
    return (
      <div className={cn(columnsClass, "min-h-6 text-xs")}>
        <span className={labelClass}>
          <span className="size-4 shrink-0" aria-hidden />
          <span className={cn("truncate", text)}>{label}</span>
        </span>
        {figures}
      </div>
    );
  }
  // The whole line toggles the charge. Every line is as tall as a line of the Buy-in record over it
  return (
    <label
      className={cn(columnsClass, "min-h-6 cursor-pointer text-xs has-disabled:cursor-default")}
    >
      <span className={labelClass}>
        <input
          type="checkbox"
          checked={!off}
          disabled={waiver.disabled}
          onChange={(event) => waiver.onChange(!event.target.checked)}
          className={cn("size-4 shrink-0 accent-[var(--accent)]", waiver.locked && "opacity-50")}
        />
        <span className={cn("truncate", text)}>{label}</span>
      </span>
      {figures}
    </label>
  );
}

/** What a folded card lists under its row: each group's total, or that it was waived. */
export function summaryItems(card: Pick<ResultCard, "lines">, currency: Currency) {
  return SUMMARY_GROUPS.flatMap((group) => {
    const lines = card.lines.filter((l) => l.group === group && l.amount !== undefined);
    if (lines.length === 0) return [];
    const due = lines.filter((l) => !l.waiver?.waived);
    const amount = due.reduce((total, l) => total + (l.amount ?? 0), 0);
    const tone = lines[0]?.tone ?? "charge";
    const value =
      due.length === 0
        ? t.game.resultCards.waived
        : formatGameAmount(cents(amount), currency, "exceptZero");
    return [{ group, value, tone }];
  });
}

/**
 * A collapsed card's line: each group's total from the left, then 合计 at the right with the final
 * result picked out, as large as the amount over it, since that row shows only what the chips come
 * to.
 */
function Summary({
  card,
  currency,
  divided,
}: {
  card: ResultCard;
  currency: Currency;
  /** A faint rule over the line, where a pinned row sits above it. */
  divided: boolean;
}) {
  const items = summaryItems(card, currency);
  // With no items the row over the line already shows the result, unless it has none from chips
  if (items.length === 0 && card.base !== undefined) return null;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-x-3 pb-1.5 whitespace-nowrap tabular-nums",
        divided ? "border-t border-line pt-1.5" : "pt-0.5",
      )}
    >
      <p className="flex min-w-0 flex-wrap gap-x-3 text-xs">
        {items.map(({ group, value, tone }) => (
          <span key={group} className={tone === "charge" ? "text-muted" : "text-highlight"}>
            {group} {value}
          </span>
        ))}
      </p>
      <span className="flex shrink-0 items-center gap-1 text-muted">
        {t.game.resultCards.total}
        <TotalChip total={card.total} currency={currency} />
      </span>
    </div>
  );
}

/**
 * A name in a card's first row. A name with a suffix cuts its base short, never the suffix, which
 * sits after the base's last line; a name without one is cut as `nameClass` cuts it.
 */
function CardName({
  name,
  suffix,
  dimmed,
  tag,
}: {
  name: string;
  suffix: string | undefined;
  dimmed: boolean;
  tag: string | undefined;
}) {
  const hasSuffix = suffix !== undefined && suffix !== "" && name.endsWith(suffix);
  if (!hasSuffix && tag === undefined) {
    return <span className={cn(nameClass, dimmed && "text-muted")}>{name}</span>;
  }
  // Read aloud as one word, `小王_1`, not as the two parts drawn, and the tag after it: 阿杰，暂停
  const spoken = tag === undefined ? name : t.game.resultCards.nameWithTag(name, tag);
  const parts = hasSuffix ? (
    <>
      <span className={cn(nameClass, "min-w-0")}>{name.slice(0, -suffix.length)}</span>
      <span className="shrink-0 whitespace-nowrap">{suffix}</span>
    </>
  ) : (
    <span className={cn(nameClass, "min-w-0")}>{name}</span>
  );
  if (tag === undefined) {
    return (
      <>
        <span className="sr-only">{spoken}</span>
        <span
          aria-hidden
          className={cn("flex min-w-0 items-end leading-tight", dimmed && "text-muted")}
        >
          {parts}
        </span>
      </>
    );
  }
  // The name's cell is a container: the name is cut first, and the tag keeps its size after it
  return (
    <>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden className="@container flex min-w-0 flex-1">
        <span className={cn("flex min-w-0 items-center gap-1", dimmed && "text-muted")}>
          <span className="flex min-w-0 items-end leading-tight">{parts}</span>
          <CardTag word={tag} />
        </span>
      </span>
    </>
  );
}

/**
 * The tag after a name. Where the name's cell cannot hold the word and two characters of the name
 * beside it (on phones about 360px wide), it is a 12px gold mark in place of the word.
 * The cell's width is read by a container query, the same for every language: 4.5rem holds the
 * longest word (Paused, 10px) with its padding and gap and two characters of a Chinese name.
 */
function CardTag({ word }: { word: string }) {
  return (
    <>
      <span className="hidden shrink-0 rounded-lg bg-highlight/15 px-1 text-[10px] leading-4 font-medium whitespace-nowrap text-highlight @[4.5rem]:inline-block">
        {word}
      </span>
      <Pause className="size-3 shrink-0 text-highlight @[4.5rem]:hidden" />
    </>
  );
}

/**
 * One person's card: a tinted row with their chips and result, then their Buy-in record, the
 * adjustments to the result and a total. A card that folds shows the row and a one-line summary.
 */
export function PersonCard({
  card,
  currency,
  open = false,
  onToggle,
  summary = true,
}: {
  card: ResultCard;
  currency: Currency;
  /** Only a card that folds takes these. */
  open?: boolean;
  onToggle?: () => void;
  /** False folds the card to its first row alone, without the line of charges and the total. */
  summary?: boolean;
}) {
  const { name, hands, chips, netChips, base, record, pinned, lines, total } = card;
  const { handsCell, chipsCell } = card;
  const hasBody = lines.length > 0 || record !== undefined;
  const folds = card.collapsible === true && hasBody;
  const expanded = hasBody && (open || !folds);
  const tappable = handsCell !== undefined || chipsCell !== undefined;
  const nameCell = (
    <>
      {folds && (
        <ChevronRight
          className={cn(
            "-ml-1 size-4 shrink-0 text-muted transition-transform",
            open && "rotate-90",
          )}
          aria-hidden
        />
      )}
      <CardName name={name} suffix={card.nameSuffix} dimmed={card.dimmed === true} tag={card.tag} />
    </>
  );
  const net = netChips === undefined ? "—" : breakable(formatSignedChips(netChips));
  const netTone = netChips === undefined ? "text-muted" : netColor(netChips);
  // Always what the chips come to. An organizer who is not playing has none, so a dash
  const amount =
    base === undefined ? (
      <span className="text-muted">—</span>
    ) : (
      <span className={netColor(base)}>
        {breakable(formatGameAmount(base, currency, "exceptZero"))}
      </span>
    );
  const cells = (
    <>
      <span className="flex min-w-0 items-center font-medium">{nameCell}</span>
      <span className="text-center">{hands}</span>
      <span className={cn(figureClass, "text-center")}>{breakable(chips)}</span>
      <span className={cn(figureClass, "text-right", netTone)}>{net}</span>
      <span className={cn(figureClass, "text-right")}>{amount}</span>
    </>
  );
  // The section does not clip what is in it, which would cut off the tap targets that reach out of
  // it, so the tinted row rounds its own corners inside the border: the lower ones too with nothing
  // under it
  const tintClass = "w-full rounded-t-[11px] bg-accent/15 px-2 has-[+:empty]:rounded-b-[11px]";
  const rowClass = cn(columnsClass, tintClass, "min-h-9 py-1 text-left");
  const foldButton = (className: string, children: ReactNode) => (
    <button type="button" aria-expanded={open} onClick={onToggle} className={className}>
      {children}
    </button>
  );
  const foldCellClass = cn(figureClass, "min-h-11 text-right tabular-nums");

  return (
    <section
      aria-label={card.tag === undefined ? name : t.game.resultCards.nameWithTag(name, card.tag)}
      className="rounded-xl border border-line bg-surface text-sm"
    >
      {tappable ? (
        // The row is a little shorter than a 44px target unless a stack is typed in it. Everything
        // tappable in it is as tall as it is, and reaches up over the gap before the card
        <div
          className={cn(
            columnsClass,
            tintClass,
            "min-h-9 [&>button]:relative [&>button]:min-h-9 [&>button]:self-stretch [&>button]:after:absolute [&>button]:after:inset-x-0 [&>button]:after:-top-2 [&>button]:after:bottom-0 [&>button:nth-child(2)]:after:-left-1.5",
          )}
        >
          {foldButton("flex min-h-11 min-w-0 items-center text-left font-medium", nameCell)}
          {handsCell ?? <span className="text-center">{hands}</span>}
          {chipsCell ?? <span className={cn(figureClass, "text-center")}>{breakable(chips)}</span>}
          {foldButton(cn(foldCellClass, netTone), net)}
          {foldButton(foldCellClass, amount)}
        </div>
      ) : folds ? (
        foldButton(
          cn(rowClass, "relative after:absolute after:inset-x-0 after:-top-2 after:bottom-0"),
          cells,
        )
      ) : (
        <div className={rowClass}>{cells}</div>
      )}
      {/* Open: the record, the pinned rows, then the lines, a faint rule between each */}
      <div className="@container px-2">
        {expanded && record}
        {pinned !== undefined && (
          <div className={cn(expanded && record !== undefined && "border-t border-line")}>
            {pinned}
          </div>
        )}
        {folds && !open && summary && (
          <Summary card={card} currency={currency} divided={pinned !== undefined} />
        )}
        {expanded && (
          <>
            <div
              className={cn(
                (record !== undefined || pinned !== undefined) &&
                  lines.length > 0 &&
                  "border-t border-line",
              )}
            >
              {lines.map((line) => (
                <Line key={line.key} line={line} currency={currency} />
              ))}
            </div>
            <TotalLine total={total} currency={currency} action={card.action} />
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Settlement results as one card per person. Cards fold to their row and a one-line summary, and the 明细
 * switch opens them all, or closes them once all are open. An organizer with anything to receive
 * comes first under a title row of their own, and the players follow under theirs.
 */
export function ResultCards({
  organizer,
  cards,
  currency,
}: {
  organizer?: ResultCard | undefined;
  cards: readonly ResultCard[];
  currency: Currency;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<CardSort>(DEFAULT_SORT);
  const everyone = organizer ? [organizer, ...cards] : cards;
  // Every card that folds, as the card itself decides: one with lines or a Buy-in record
  const foldable = everyone.filter(
    (card) => card.collapsible && (card.lines.length > 0 || card.record !== undefined),
  );
  const allOpen = foldable.length > 0 && foldable.every((card) => open.has(card.id));

  function toggle(id: string) {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  }
  const card = (person: ResultCard) => (
    <PersonCard
      key={person.id}
      card={person}
      currency={currency}
      open={open.has(person.id)}
      onToggle={() => toggle(person.id)}
    />
  );

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="-mb-2 flex min-h-11 items-center justify-between gap-2">
        <h3 className="font-semibold">{t.game.resultCards.gameSummary}</h3>
        {foldable.length > 0 && (
          <MiniSwitch
            label={t.game.resultCards.details}
            className={headingTargetClass}
            checked={allOpen}
            onChange={(on) => setOpen(new Set(on ? foldable.map(({ id }) => id) : []))}
          />
        )}
      </div>
      {organizer && (
        <>
          <ColumnTitles first={t.game.resultCards.host} />
          {card(organizer)}
        </>
      )}
      <ColumnTitles
        first={t.common.player}
        sort={sort}
        onSort={(column) => setSort(nextSort(sort, column))}
      />
      {sortResultCards(cards, sort).map(card)}
    </div>
  );
}
