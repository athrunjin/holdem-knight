import type { Currency } from "@holdem-knight/core";
import { ChevronDown, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import { ChipStack } from "@/components/ChipStack";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { TextMenu } from "@/components/TextMenu";
import { useBooks } from "@/data";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import type { filterChoices } from "@/lib/income-filter";

/** Each currency's name, for a reader: the chips show the marks alone. */
const CURRENCY_NAMES: Record<Currency | "all", string> = {
  all: t.gamePages.list.all,
  CNY: t.gamePages.list.panda,
  AUD: t.gamePages.list.kangaroo,
};

/**
 * The marks a currency choice shows: both, panda points first, for all of them. `wide` keeps one
 * mark in the room both take, centred, so a chip that also offers all keeps one width.
 */
function Marks({ value, wide = false }: { value: Currency | "all"; wide?: boolean }) {
  return (
    <span className={cn("flex items-center justify-center gap-0.5", wide && "w-[2.625rem]")}>
      {value === "all" ? (
        <>
          <CurrencyIcon currency="CNY" className="size-5 shrink-0" />
          <CurrencyIcon currency="AUD" className="size-5 shrink-0" />
        </>
      ) : (
        <CurrencyIcon currency={value} className="size-5 shrink-0" />
      )}
    </span>
  );
}

/** One value a single-choice filter offers. */
export interface MenuValue {
  readonly value: string;
  /** What its line in the list shows */
  readonly label: ReactNode;
  /** Its name, for a reader where the label is not text, and on the chip where it is chosen */
  readonly face: string;
  /** Listed struck out and not for picking: it has nothing behind it */
  readonly disabled?: boolean;
}

/** One option of a filter of switches, shown in its own color while it is on. */
export interface SwitchValue {
  readonly value: string;
  readonly label: string;
  /** Its color while on */
  readonly className: string;
}

/** One filter of the panel, in the order the page has them. */
export type FilterChip =
  | {
      readonly kind: "menu";
      readonly label: string;
      /** What its option for none chosen reads. 不限 unless said */
      readonly anyLabel?: string;
      /** Missing, or one not offered, for none chosen */
      readonly value: string | undefined;
      readonly values: readonly MenuValue[];
      readonly onChange: (value: string | undefined) => void;
    }
  | {
      readonly kind: "toggle";
      readonly label: string;
      readonly on: boolean;
      readonly onChange: (on: boolean) => void;
    }
  | {
      readonly kind: "multi";
      readonly label: string;
      readonly values: readonly SwitchValue[];
      readonly on: readonly string[];
      /** With the values on, in the order offered */
      readonly onChange: (on: readonly string[]) => void;
    };

interface FilterBarProps {
  /** Missing where the bar narrows by something else than the currency */
  currency?: {
    readonly value: Currency | "all";
    readonly options: readonly (Currency | "all")[];
    /** Called only for another currency than the one in force */
    readonly onChange: (value: Currency | "all") => void;
  };
  /** What the panel under 筛选 holds, in order. None leaves the currency alone on the line */
  filters: readonly FilterChip[];
  /** Puts every filter back to how it starts. Shown at the end of the panel while any of them is on */
  onClear?: () => void;
  /** Which edge of the currency chip its list hangs from: the right one at the right end of a line */
  align?: "left" | "right";
  /**
   * Where whether the panel was left open is kept while the app is open, the page's own view key,
   * so a page come back to from a game has it as it was left. Missing, it starts closed each time
   */
  memoryKey?: string;
  /**
   * Said to a reader, politely, as it changes: how many games the filters leave, on a page where
   * the bar narrows a list of games
   */
  announce?: string;
  className?: string;
}

/**
 * Whether each page's panel was left open, kept while the app is open, by the page's view key, for
 * the books in use: signing out or opening other books forgets them all.
 */
const leftOpen = new Map<string, boolean>();
let leftFor: string | undefined;

/** Forgets the panels left open where the books in use are no longer those they were left in. */
function keptFor(books: string) {
  if (books !== leftFor) {
    leftOpen.clear();
    leftFor = books;
  }
  return leftOpen;
}

const chip =
  "h-9 gap-1 rounded-lg border bg-surface px-3 text-sm whitespace-nowrap transition-colors duration-200 ease-out";
const quiet = "border-line font-normal text-muted";
const lit = "border-highlight font-medium text-text tabular-nums";

const isOn = (filter: FilterChip) =>
  filter.kind === "menu"
    ? filter.values.some(({ value, disabled }) => value === filter.value && !disabled)
    : filter.kind === "toggle"
      ? filter.on
      : filter.on.length < filter.values.length;

function CurrencyChip({
  currency,
  align = "left",
}: {
  currency: NonNullable<FilterBarProps["currency"]>;
  align?: "left" | "right" | undefined;
}) {
  // Where all is offered, the chip keeps the width of both marks whichever is chosen
  const wide = currency.options.includes("all");
  return (
    <div className="shrink-0">
      <TextMenu<Currency | "all">
        align={align}
        label={t.me.income.currency}
        options={currency.options.map((value) => ({
          value,
          name: CURRENCY_NAMES[value],
          // The one in force stands on a fill, the others are dimmed, as the marks alone show it
          label: (
            <span
              className={cn(
                "flex h-8 items-center rounded-lg px-1.5",
                value === currency.value ? "bg-line" : "opacity-50",
              )}
            >
              <Marks value={value} />
            </span>
          ),
          chosen: <Marks value={value} wide={wide} />,
        }))}
        value={currency.value}
        // Picking the currency in force changes nothing
        onChange={(value) => value !== currency.value && currency.onChange(value)}
        floating
        faceClassName={cn(chip, "border-line text-text")}
      />
    </div>
  );
}

/**
 * One option of the panel, 44px tall: a real radio or checkbox, unseen, in a chip that shows it.
 * Chosen, the chip has a gold border and white text; one with nothing behind it is struck out.
 */
function Option({
  type,
  name,
  checked,
  disabled = false,
  label,
  readerName,
  className,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  disabled?: boolean | undefined;
  label: ReactNode;
  readerName?: string | undefined;
  /** In place of the gold border, for a switch shown in its own color */
  className?: string;
  onChange: () => void;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 max-w-full min-w-11 cursor-pointer items-center justify-center rounded-lg border bg-surface px-3 text-sm whitespace-nowrap transition-colors duration-200 ease-out",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-highlight",
        className ?? (checked ? lit : quiet),
        disabled &&
          "cursor-default text-muted line-through decoration-muted decoration-[length:1.5px] opacity-60",
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-label={readerName}
        onChange={onChange}
        className="sr-only"
      />
      {/* A name a host chose is cut short inside the panel; its reader's name stays whole */}
      <span className="flex min-w-0 items-center truncate">{label}</span>
    </label>
  );
}

/** One filter of the panel: its muted label, then its options as chips that wrap. */
function Group({ filter }: { filter: FilterChip }) {
  const name = useId();
  const labelId = `${name}-label`;
  const options =
    filter.kind === "menu" ? (
      <>
        <Option
          type="radio"
          name={name}
          checked={!isOn(filter)}
          label={filter.anyLabel ?? t.me.income.any}
          onChange={() => filter.onChange(undefined)}
        />
        {filter.values.map(({ value, label, face, disabled }) => (
          <Option
            key={value}
            type="radio"
            name={name}
            checked={filter.value === value && !disabled}
            disabled={disabled}
            label={label}
            readerName={face}
            onChange={() => filter.onChange(value)}
          />
        ))}
      </>
    ) : filter.kind === "toggle" ? (
      <>
        <Option
          type="radio"
          name={name}
          checked={!filter.on}
          label={t.me.income.any}
          onChange={() => filter.onChange(false)}
        />
        <Option
          type="radio"
          name={name}
          checked={filter.on}
          label={t.ui.filterBar.only(filter.label)}
          onChange={() => filter.onChange(true)}
        />
      </>
    ) : (
      filter.values.map(({ value, label, className }) => {
        const on = filter.on.includes(value);
        return (
          <Option
            key={value}
            type="checkbox"
            name={name}
            checked={on}
            label={
              // On in its own color, off gray and struck through, as the guide's text switches
              <span
                className={
                  on
                    ? cn("font-medium", className)
                    : "text-muted line-through decoration-muted decoration-[length:1.5px]"
                }
              >
                {label}
              </span>
            }
            readerName={label}
            className="border-line"
            onChange={() =>
              // Kept in the order offered, whatever order they were switched in
              filter.onChange(
                filter.values
                  .map((option) => option.value)
                  .filter((option) =>
                    option === value ? !filter.on.includes(option) : filter.on.includes(option),
                  ),
              )
            }
          />
        );
      })
    );
  return (
    <div className="py-1.5">
      <p id={labelId} className="pb-1.5 text-xs text-muted">
        {filter.label}
      </p>
      {filter.kind === "multi" ? (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset does not wrap its chips in a row
        <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
          {options}
        </div>
      ) : (
        <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
          {options}
        </div>
      )}
    </div>
  );
}

/** The order currencies are listed in on every page: all of them, then panda points, then kangaroo. */
export const CURRENCY_ORDER: readonly (Currency | "all")[] = ["all", "CNY", "AUD"];

const inOrder = (options: readonly (Currency | "all")[]) =>
  [...options].sort((a, b) => CURRENCY_ORDER.indexOf(a) - CURRENCY_ORDER.indexOf(b));

/**
 * What narrows the cards or the list under it: one line that always fits, the currency as its
 * mark, a divider, then one 筛选 button, gold-edged with how many filters are on while any is. The
 * button unfolds a panel in the page under the line, which pushes what is under it down: each
 * filter as a group of chips under its muted label, a choice counting at once, and 清除 at its end
 * while any is on. It stays open while choices are made, and closes on the button or Escape.
 * Without filters the currency stands alone.
 */
export function FilterBar({
  currency,
  filters,
  onClear,
  align,
  memoryKey,
  announce,
  className,
}: FilterBarProps) {
  const books = useBooks();
  const booksKey = books.status === "open" ? books.key : books.status;
  const [open, setOpenState] = useState(
    () => (memoryKey !== undefined && keptFor(booksKey).get(memoryKey)) || false,
  );
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (memoryKey !== undefined) keptFor(booksKey).set(memoryKey, next);
  };
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const on = filters.filter(isOn).length;
  const close = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !open) return;
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className={cn("min-w-0", className)}>
      {announce !== undefined && (
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset does not lay its chips out in a row */}
      <div
        role="group"
        aria-label={t.me.income.filter}
        className="flex min-h-11 min-w-0 items-center gap-2"
      >
        {currency && (
          <CurrencyChip
            currency={{ ...currency, options: inOrder(currency.options) }}
            align={align}
          />
        )}
        {filters.length > 0 && (
          <>
            {currency && <span className="h-5 w-px shrink-0 bg-line" aria-hidden />}
            <button
              ref={button}
              type="button"
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => setOpen(!open)}
              onKeyDown={close}
              className="group flex min-h-11 shrink-0 items-center focus-visible:outline-none"
            >
              <span
                className={cn(
                  "flex items-center group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-highlight",
                  chip,
                  on > 0 ? lit : quiet,
                )}
              >
                {t.ui.filterBar.button(on)}
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                  aria-hidden
                />
              </span>
            </button>
          </>
        )}
      </div>
      {filters.length > 0 && (
        // Of no fixed height, so it opens by its grid row, and what is under it moves with it
        // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the panel from any option in it
        <div
          id={panel}
          inert={!open}
          onKeyDown={close}
          className={cn(
            "grid transition-[grid-template-rows,opacity] motion-reduce:transition-none",
            open
              ? "grid-rows-[1fr] opacity-100 duration-350 ease-out"
              : "grid-rows-[0fr] opacity-0 duration-250 ease-in",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            {/* Room round its options for their focus rings, which the fold would cut off */}
            <div className="mt-1 mb-2 rounded-2xl border border-line bg-surface px-3 pt-1 pb-2">
              {filters.map((filter) => (
                <Group key={filter.label} filter={filter} />
              ))}
              {onClear && on > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    aria-label={t.ui.filterBar.clearFilters}
                    onClick={() => {
                      onClear();
                      // Its own place goes, so focus goes back to the button
                      button.current?.focus();
                    }}
                    className="flex min-h-11 items-center gap-1 px-1 text-sm whitespace-nowrap text-muted"
                  >
                    <X className="size-4" aria-hidden />
                    {t.ui.filterBar.clear}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** So many chips for one point, with the marks a new game's ratio has. */
function Ratio({ chips, currency }: { chips: number; currency: Currency }) {
  return (
    <span className="flex items-center gap-1 tabular-nums">
      {chips}
      <ChipStack ground="var(--surface)" className="size-5" />
      <span className="text-muted">=</span>1
      <CurrencyIcon currency={currency} className="size-5 shrink-0" />
    </span>
  );
}

type Choices = ReturnType<typeof filterChoices>;

/** The ratio chip: the ratios on offer in the currency, each as chips to one point. */
export function ratioChip(
  choices: Choices,
  value: string | undefined,
  currency: Currency | "all",
  onChange: (value: string | undefined) => void,
): FilterChip {
  return {
    kind: "menu",
    label: t.me.income.ratio,
    value,
    values: choices.ratios.map(({ value: ratio, chips }) => ({
      value: ratio,
      face: `${chips} : 1`,
      label: currency === "all" ? `${chips} : 1` : <Ratio chips={chips} currency={currency} />,
    })),
    onChange,
  };
}

/** The blinds chip: the blinds on offer in the currency. */
export function blindsChip(
  choices: Choices,
  value: string | undefined,
  onChange: (value: string | undefined) => void,
): FilterChip {
  return {
    kind: "menu",
    label: t.me.income.blinds,
    value,
    values: choices.blinds.map(({ value: blinds, name }) => ({
      value: blinds,
      face: name,
      label: <span className="tabular-nums">{name}</span>,
    })),
    onChange,
  };
}
