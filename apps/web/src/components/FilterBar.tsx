import type { Currency } from "@holdem-knight/core";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ChipStack } from "@/components/ChipStack";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { TextMenu } from "@/components/TextMenu";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { type FilterChoices, toggled } from "@/lib/income-filter";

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

/** One value a filter offers, which a tap lights or puts out. */
export interface MenuValue {
  readonly value: string;
  /** What its chip shows */
  readonly label: ReactNode;
  /** Its whole name, for a reader, and as the chip's title where the chip shows it cut short */
  readonly face: string;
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
      /** Values of which any may be lit: none lit narrows nothing */
      readonly kind: "choice";
      readonly label: string;
      /** Those some game behind it has. The row shows only with two or more */
      readonly values: readonly MenuValue[];
      /** The values lit. One not offered is not shown */
      readonly on: readonly string[];
      /** With the values lit, in the order offered */
      readonly onChange: (on: readonly string[]) => void;
    }
  | {
      /** One option, lit or not, as 未结清. The page leaves it out where it has nothing behind it */
      readonly kind: "toggle";
      readonly label: string;
      /** What its one option reads */
      readonly option: string;
      readonly on: boolean;
      readonly onChange: (on: boolean) => void;
    }
  | {
      /** Switches, all on at first: one off leaves out the games that have it */
      readonly kind: "multi";
      readonly label: string;
      /** Those some game behind it has. The row shows with one or more */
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
  /**
   * What the panel under 筛选 holds, in order. A filter with nothing to choose is not shown, and
   * with none shown the currency stands alone on the line
   */
  filters: readonly FilterChip[];
  /** Puts every filter back to how it starts. Shown at the foot of the panel while any is on */
  onClear?: () => void;
  /** Which edge of the currency chip its list hangs from: the right one at the right end of a line */
  align?: "left" | "right";
  /**
   * Said to a reader, politely, as it changes: how many games the filters leave, on a page where
   * the bar narrows a list of games
   */
  announce?: string;
  className?: string;
}

const chip =
  "h-9 gap-1 rounded-lg border bg-surface px-3 text-sm whitespace-nowrap transition-colors duration-200 ease-out";
const quiet = "border-line font-normal text-muted";
const lit = "border-highlight font-medium text-text tabular-nums";

/** Whether a filter shows: two values or more to choose among, one switch or more, or its option. */
const isShown = (filter: FilterChip) =>
  filter.kind === "choice"
    ? filter.values.length >= 2
    : filter.kind === "multi"
      ? filter.values.length > 0
      : true;

const isOn = (filter: FilterChip) =>
  filter.kind === "choice"
    ? filter.values.some(({ value }) => filter.on.includes(value))
    : filter.kind === "toggle"
      ? filter.on
      : filter.values.some(({ value }) => !filter.on.includes(value));

/** The longest name a chip shows whole, in characters. */
const NAME_SHOWN = 7;

/**
 * A name as a chip shows it: whole up to seven characters, else its first three and last three
 * with an ellipsis between, counted in characters (code points) and not in bytes.
 */
export function shortName(name: string): string {
  const characters = [...name];
  if (characters.length <= NAME_SHOWN) return name;
  return `${characters.slice(0, 3).join("")}\u2026${characters.slice(-3).join("")}`;
}

/** The lines a row of chips this wide takes, laid out as flex-wrap lays them out. */
function linesOf(widths: readonly number[], room: number, gap: number): number {
  let lines = 0;
  let used = 0;
  for (const width of widths) {
    if (lines === 0 || used + gap + width > room + 0.5) {
      lines += 1;
      used = width;
    } else {
      used += gap + width;
    }
  }
  return lines;
}

/**
 * Which options of a row to fold behind 更多 so the row keeps to two lines, 更多 last: none where
 * all fit, else unlit ones taken from the end until the rest and 更多 fit. A lit one is never folded.
 */
export function foldedOf(
  widths: readonly number[],
  litAt: readonly boolean[],
  room: number,
  gap: number,
  moreWidth: number,
): number[] {
  if (linesOf(widths, room, gap) <= 2) return [];
  const folded: number[] = [];
  for (let i = widths.length - 1; i >= 0; i--) {
    if (litAt[i]) continue;
    folded.push(i);
    const kept = widths.filter((_, j) => !folded.includes(j));
    if (linesOf([...kept, moreWidth], room, gap) <= 2) break;
  }
  return folded;
}

function CurrencyChip({
  currency,
  align = "left",
  onOpen,
}: {
  currency: NonNullable<FilterBarProps["currency"]>;
  align?: "left" | "right" | undefined;
  /** A tap on the chip, which opens its list */
  onOpen: () => void;
}) {
  // Where all is offered, the chip keeps the width of both marks whichever is chosen
  const wide = currency.options.includes("all");
  return (
    // Its list opening closes the panel: the chip's own button takes the tap, this only hears it
    <div className="shrink-0" onClickCapture={onOpen}>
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

/** An option's chip: 44px tall and at least as wide, on `surface`, with a border only while lit. */
const optionClass =
  "flex h-11 max-w-full min-w-11 cursor-pointer items-center justify-center rounded-lg border bg-surface px-3 text-sm whitespace-nowrap tabular-nums transition-colors duration-200 ease-out has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-highlight";
const optionQuiet = "border-transparent font-normal text-muted";
const optionLit = "border-highlight font-medium text-text";

/** One option of the panel: a real checkbox, unseen, in a chip that shows it. */
function Option({
  checked,
  label,
  readerName,
  className,
  hidden = false,
  onChange,
}: {
  checked: boolean;
  label: ReactNode;
  readerName?: string | undefined;
  /** In place of the gold border, for a switch shown in its own color */
  className?: string;
  /** Folded behind 更多 */
  hidden?: boolean;
  onChange: () => void;
}) {
  // A name cut short in the chip keeps its whole self as the title
  const title = typeof label === "string" && readerName !== undefined && label !== readerName;
  return (
    <label
      data-option
      hidden={hidden}
      {...(title && { title: readerName })}
      className={cn(optionClass, className ?? (checked ? optionLit : optionQuiet))}
    >
      <input
        type="checkbox"
        checked={checked}
        aria-label={readerName}
        onChange={onChange}
        className="sr-only"
      />
      <span className="flex min-w-0 items-center truncate">{label}</span>
    </label>
  );
}

/** 更多's chip: no fill, a dashed `line` border, muted. */
const moreClass =
  "flex h-11 min-w-11 items-center justify-center rounded-lg border border-dashed border-line px-3 text-sm whitespace-nowrap text-muted tabular-nums";

/** The gap between options, both ways, in pixels (`gap-1.5`). */
const OPTION_GAP = 6;

/**
 * The options of a filter of values: as many as two lines hold, the rest behind a last chip
 * 更多 n, which unfolds the row in place until the panel closes. `opened` counts the panel's
 * openings: each new one folds the row again. What is folded is worked out when the panel opens,
 * when 更多 is tapped and when the row's width changes, never as options are lit or put out: an
 * option that shows stays under the finger until the panel closes.
 */
function Choices({
  filter,
  opened,
}: {
  filter: Extract<FilterChip, { kind: "choice" }>;
  opened: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  // The values folded, by value, so a value offered or taken away meanwhile moves nothing else
  const [folded, setFolded] = useState<readonly string[]>([]);
  const [unfolded, setUnfolded] = useState(false);
  // Folded again while rendering a new opening, so the row keeps its element, and with it the
  // closed style its open transition starts from
  const [foldedAt, setFoldedAt] = useState(opened);
  if (foldedAt !== opened) {
    setFoldedAt(opened);
    setUnfolded(false);
  }
  const [focusAt, setFocusAt] = useState<number>();
  const litAt = filter.values.map(({ value }) => filter.on.includes(value));
  // Read when the row is folded, which what is lit does not start
  const now = useRef({ values: filter.values, litAt });
  now.current = { values: filter.values, litAt };

  // Laid out with every option shown, then folded to two lines before it is painted
  // biome-ignore lint/correctness/useExhaustiveDependencies: `opened` is what folds the row again
  useLayoutEffect(() => {
    const row = box.current;
    if (!row || unfolded) {
      setFolded([]);
      return;
    }
    let width = -1;
    const fold = () => {
      // Only a new width folds the row again, not a chip growing as it is lit
      if (row.clientWidth === width) return;
      width = row.clientWidth;
      const { values, litAt: lit } = now.current;
      const chips = [...row.querySelectorAll<HTMLElement>("[data-option]")];
      const wasHidden = chips.map((chip) => chip.hidden);
      for (const chip of chips) chip.hidden = false;
      const widths = chips.map((chip) => chip.getBoundingClientRect().width);
      chips.forEach((chip, i) => {
        chip.hidden = wasHidden[i] ?? false;
      });
      const next = foldedOf(
        widths,
        lit,
        row.clientWidth,
        OPTION_GAP,
        measure.current?.getBoundingClientRect().width ?? 0,
      ).map((i) => values[i]?.value ?? "");
      setFolded((was) => (was.join() === next.join() ? was : next));
    };
    fold();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(fold);
    watch.observe(row);
    return () => watch.disconnect();
  }, [opened, unfolded]);

  // Unfolded, focus goes to the first option that was folded, where 更多 was
  useEffect(() => {
    if (focusAt === undefined) return;
    box.current?.querySelectorAll<HTMLInputElement>("[data-option] input")[focusAt]?.focus();
    setFocusAt(undefined);
  }, [focusAt]);

  const hidden = unfolded
    ? []
    : filter.values.flatMap(({ value }, i) => (folded.includes(value) ? [i] : []));
  return (
    <div ref={box} className="relative flex min-w-0 flex-wrap gap-1.5">
      {filter.values.map(({ value, label, face }, i) => (
        <Option
          key={value}
          checked={litAt[i] ?? false}
          label={label}
          readerName={face}
          hidden={hidden.includes(i)}
          onChange={() =>
            filter.onChange(
              toggled(
                filter.on,
                value,
                filter.values.map((option) => option.value),
              ),
            )
          }
        />
      ))}
      {hidden.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setFocusAt(Math.min(...hidden));
            setUnfolded(true);
          }}
          className={moreClass}
        >
          {t.ui.filterBar.more(hidden.length)}
        </button>
      )}
      {/* Unseen, to know how wide 更多 is before it is shown */}
      <span
        ref={measure}
        aria-hidden
        className={cn(moreClass, "pointer-events-none invisible absolute top-0 left-0")}
      >
        {t.ui.filterBar.more(10 ** String(filter.values.length).length - 1)}
      </span>
    </div>
  );
}

/** One filter of the panel, one row: its muted label at the left, its options at the right. */
function Group({ filter, index, opened }: { filter: FilterChip; index: number; opened: number }) {
  const labelId = `${useId()}-label`;
  const options =
    filter.kind === "choice" ? (
      <Choices filter={filter} opened={opened} />
    ) : (
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {filter.kind === "toggle" ? (
          <Option
            checked={filter.on}
            label={filter.option}
            onChange={() => filter.onChange(!filter.on)}
          />
        ) : (
          filter.values.map(({ value, label, className }) => {
            const on = filter.on.includes(value);
            return (
              <Option
                key={value}
                checked={on}
                label={
                  // On in its own color, off muted and struck through, as the guide's text switches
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
                className="border-transparent"
                onChange={() =>
                  // Kept in the order offered, whatever order they were switched in
                  filter.onChange(
                    toggled(
                      filter.on,
                      value,
                      filter.values.map((option) => option.value),
                    ),
                  )
                }
              />
            );
          })
        )}
      </div>
    );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset does not lay its label and chips out in two columns
    <div
      role="group"
      aria-labelledby={labelId}
      className="filter-panel-row grid grid-cols-[3.25rem_minmax(0,1fr)] py-1"
      style={{ "--row": index } as CSSProperties}
    >
      {/* A word too long for its column breaks rather than running under the options */}
      {/* On the first 44px line of its options, however many lines they wrap to */}
      <p
        id={labelId}
        className="flex min-h-11 items-center self-start pr-1 text-xs leading-tight text-muted"
      >
        <span className="min-w-0 wrap-break-word hyphens-auto">{filter.label}</span>
      </p>
      {options}
    </div>
  );
}

/** The order currencies are listed in on every page: all of them, then panda points, then kangaroo. */
export const CURRENCY_ORDER: readonly (Currency | "all")[] = ["all", "CNY", "AUD"];

const inOrder = (options: readonly (Currency | "all")[]) =>
  [...options].sort((a, b) => CURRENCY_ORDER.indexOf(a) - CURRENCY_ORDER.indexOf(b));

/**
 * Whether an element is a bar laid over the page, fixed or sticky with a background of its own, as
 * the bottom navigation: dimmed whole, its background would let the page show through it.
 */
function isOverlaidBar(element: Element): boolean {
  const style = getComputedStyle(element);
  if (style.position !== "fixed" && style.position !== "sticky") return false;
  const background = style.backgroundColor.replace(/\s+/g, "");
  const clear =
    background === "" ||
    background === "transparent" ||
    /,0\)$/.test(background) ||
    /\/0\)$/.test(background);
  const blurred = (style.backdropFilter || "none") !== "none";
  return !clear || blurred;
}

/**
 * While the panel is open, everything outside the bar and the panel is dimmed, the page's title
 * and the navigation included: each sibling of the bar and of each of its ancestors. A bar laid
 * over the page keeps its background whole and only what is in it is dimmed, so the page never
 * shows through it. A tap there, or a middle click, only closes the panel, and nothing behind it
 * acts; the page still scrolls. If focus was in the bar or the panel, it goes to the button, as on
 * 收起. What comes into the page meanwhile, as the list narrowing, is dimmed as it comes.
 */
function useDim(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  close: (focusButton: boolean) => void,
) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useLayoutEffect(() => {
    if (!open) return;
    const marked = new Set<Element>();
    const dim = (element: Element) => {
      if (element.tagName === "SCRIPT") return;
      if (element.getAttribute(DIM) !== "on") element.setAttribute(DIM, "on");
      marked.add(element);
    };
    const mark = () => {
      for (let node = root.current; node?.parentElement; node = node.parentElement) {
        if (node === document.body) break;
        for (const sibling of node.parentElement.children) {
          if (sibling === node || sibling.tagName === "SCRIPT") continue;
          if (isOverlaidBar(sibling)) {
            for (const child of sibling.children) dim(child);
          } else {
            dim(sibling);
          }
        }
      }
    };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(document.body, { childList: true, subtree: true });

    const inside = (target: EventTarget | null) =>
      target instanceof Node && (root.current?.contains(target) ?? false);
    // Where focus was when the press began, before the press could move it
    let focusWasInside = false;
    const onClick = (event: MouseEvent) => {
      if (inside(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current(focusWasInside || inside(document.activeElement));
    };
    // Nothing behind the dim hears a press either, though the page still scrolls under it
    const onPointer = (event: Event) => {
      if (inside(event.target)) return;
      focusWasInside = inside(document.activeElement);
      event.stopPropagation();
    };
    // Nor takes focus from where it is
    const onMouse = (event: Event) => {
      if (inside(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("auxclick", onClick, true);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("mousedown", onMouse, true);

    return () => {
      watch.disconnect();
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("auxclick", onClick, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("mousedown", onMouse, true);
      // Fades back in, then gives the elements their own transitions back
      for (const element of marked) element.setAttribute(DIM, "off");
      window.setTimeout(() => {
        for (const element of marked) {
          if (element.getAttribute(DIM) === "off") element.removeAttribute(DIM);
        }
      }, UNDIM_MS);
    };
  }, [open, root]);
}

/** The attribute that dims an element while a filter panel is open (`styles.css`). */
const DIM = "data-filter-dim";
/** How long the dim takes to go (`styles.css`). */
const UNDIM_MS = 200;

/**
 * What narrows the cards or the list under it: one line that always fits, the currency as its
 * mark, a divider, then one 筛选 button, gold-edged with how many filters are on while any is. The
 * button unfolds a panel in the page under the line, which pushes what is under it down: one row
 * for each filter with something to choose, its label at the left and its options at the right, a
 * tap counting at once, then a foot row with 清除 while any is on and 收起. The rest of the page is
 * dimmed meanwhile. It stays open while choices are made, and closes on the button, 收起, Escape,
 * a tap on the dim, focus leaving it, or no row being left. Without a filter to show the currency
 * stands alone.
 */
export function FilterBar({
  currency,
  filters,
  onClear,
  align,
  announce,
  className,
}: FilterBarProps) {
  const [open, setOpenState] = useState(false);
  // Each opening starts with every row folded to two lines. Counted, not remounted: a row keeps its
  // element, so its open transition has the closed style to start from
  const [opened, setOpened] = useState(0);
  const setOpen = (next: boolean) => {
    if (next && !open) setOpened((count) => count + 1);
    setOpenState(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const shown = filters.filter(isShown);
  const on = shown.filter(isOn).length;
  // With no row left it closes, so it cannot open again by itself when rows come back
  if (open && shown.length === 0) setOpenState(false);
  const closeTo = () => {
    setOpen(false);
    button.current?.focus();
  };
  // Escape closes it from anywhere in the bar, the currency chip included
  const close = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !open) return;
    closeTo();
  };
  // Focus gone by keyboard to something outside the bar and the panel closes it, and stays there.
  // Not to an element that holds the bar, as `main`, which a tap on a chip's text gives focus to
  const leave = (event: FocusEvent) => {
    if (!open) return;
    const to = event.relatedTarget;
    const bar = event.currentTarget;
    if (to instanceof Node && !bar.contains(to) && !to.contains(bar)) setOpen(false);
  };
  useDim(root, open && shown.length > 0, (focusButton) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  });

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the panel from anywhere in the bar
    <div ref={root} onKeyDown={close} onBlur={leave} className={cn("min-w-0", className)}>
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
            onOpen={() => open && setOpen(false)}
          />
        )}
        {shown.length > 0 && (
          <>
            {currency && <span className="h-5 w-px shrink-0 bg-line" aria-hidden />}
            <button
              ref={button}
              type="button"
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => setOpen(!open)}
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
      {shown.length > 0 && (
        // Of no fixed height, so it opens by its grid row, and what is under it moves with it.
        // Its motion is in `styles.css`
        <div id={panel} inert={!open} data-open={open || undefined} className="filter-panel">
          <div className="min-h-0 overflow-hidden">
            {/* Room at the right and the foot for the focus rings, which the fold would cut off */}
            <div className="border-b border-line pr-1 pb-1">
              {shown.map((filter, index) => (
                <Group key={filter.label} filter={filter} index={index} opened={opened} />
              ))}
              <div
                className="filter-panel-row flex min-h-11 items-center justify-between"
                style={{ "--row": shown.length - 1 } as CSSProperties}
              >
                {onClear && on > 0 ? (
                  <button
                    type="button"
                    aria-label={t.ui.filterBar.clearFilters}
                    onClick={() => {
                      onClear();
                      // Its own place goes, so focus goes back to the button
                      button.current?.focus();
                    }}
                    className="flex min-h-11 items-center gap-1 pr-1 text-sm whitespace-nowrap text-muted"
                  >
                    <X className="size-4" aria-hidden />
                    {t.ui.filterBar.clear}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={closeTo}
                  className="flex min-h-11 items-center gap-1 pl-1 text-sm whitespace-nowrap text-muted"
                >
                  {t.ui.filterBar.collapse}
                  <ChevronUp className="size-4" aria-hidden />
                </button>
              </div>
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

/** The ratio row: the ratios on offer in the currency, each as chips to one point. */
export function ratioChip(
  choices: FilterChoices,
  on: readonly string[],
  currency: Currency | "all",
  onChange: (on: readonly string[]) => void,
): FilterChip {
  return {
    kind: "choice",
    label: t.me.income.ratio,
    on,
    values: choices.ratios.map(({ value: ratio, chips }) => ({
      value: ratio,
      face: `${chips} : 1`,
      label: currency === "all" ? `${chips} : 1` : <Ratio chips={chips} currency={currency} />,
    })),
    onChange,
  };
}

/** The blinds row: the blinds on offer in the currency. */
export function blindsChip(
  choices: FilterChoices,
  on: readonly string[],
  onChange: (on: readonly string[]) => void,
): FilterChip {
  return {
    kind: "choice",
    label: t.me.income.blinds,
    on,
    values: choices.blinds.map(({ value: blinds, name }) => ({
      value: blinds,
      face: name,
      label: name,
    })),
    onChange,
  };
}
