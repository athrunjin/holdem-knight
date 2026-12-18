import { ArrowDownUp, ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { InfoButton } from "@/components/InfoButton";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";

/** The switch-over mark after a saved setting's name on an option's row. */
export const SWITCH_MARK = <ArrowDownUp className="size-3.5 shrink-0 text-muted" aria-hidden />;

interface OptionRowProps {
  label: string;
  /** An explanation behind the (i) after the name */
  info?: string;
  /** A muted line under the name, such as why the switch cannot be turned off */
  detail?: string;
  checked: boolean;
  disabled?: boolean;
  /** The saved setting in use, which lists the others: shown while the option is on */
  menu?: ReactNode;
  /** Whether the details under the row are open */
  open: boolean;
  onToggleOpen: () => void;
  onChange: (checked: boolean) => void;
  /** Ties the chevron to the details it opens */
  detailsId: string;
}

/**
 * One option of a new game's setup on one row: its switch at the left and its name, and while it
 * is on, at the right, the saved setting in use, which switches to another with a tap, then a
 * chevron that opens the option's details in place under the row. Off, only the switch and the
 * name show. Turning it on does not open the details.
 */
export function OptionRow({
  label,
  info,
  detail,
  checked,
  disabled = false,
  menu,
  open,
  onToggleOpen,
  onChange,
  detailsId,
}: OptionRowProps) {
  const id = useId();
  return (
    <div className="flex min-h-14 items-center gap-1">
      {/* The switch and the name are one label, a target of their own up to the (i) */}
      <label
        htmlFor={id}
        className="-ml-1 flex min-h-11 min-w-0 shrink-0 cursor-pointer items-center gap-3 pl-1 has-disabled:cursor-default"
      >
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="relative h-7 w-12 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-highlight peer-disabled:opacity-60 after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
        />
        <span className="min-w-0">
          <span
            className={cn(
              "block font-semibold whitespace-nowrap transition-colors",
              !checked && "text-muted",
            )}
          >
            {label}
          </span>
          {detail && <span className="block text-xs text-muted">{detail}</span>}
        </span>
      </label>
      {info && <InfoButton title={label} text={info} small className="mx-1.5" />}
      {checked && (
        <>
          <div className="flex min-w-0 flex-1 justify-end">{menu}</div>
          <span aria-hidden className="ml-1.5 h-6 w-px shrink-0 bg-line" />
          <button
            type="button"
            aria-label={
              open ? t.ui.optionRow.hideDetails(label) : t.ui.optionRow.showDetails(label)
            }
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={onToggleOpen}
            className="-mr-2 grid size-11 shrink-0 place-items-center text-muted"
          >
            <ChevronDown
              className={cn(
                "size-4.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </>
      )}
    </div>
  );
}

/**
 * An option's details under its row, kept in the page while closed so nothing typed is lost:
 * they open by their grid row, 350ms ease-out, and close the same way backward, 250ms ease-in.
 * Clipped only while closed or moving, so once open the targets and focus rings inside that reach
 * past their fields are whole.
 */
export function OptionDetails({
  id,
  open,
  children,
}: {
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  const [settled, setSettled] = useState(open);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    // With motion turned down there is no transition to wait for
    setSettled(open && reducedMotion());
  }
  return (
    <div
      id={id}
      inert={!open}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && open) setSettled(true);
      }}
      className={cn(
        "grid transition-[grid-template-rows,opacity] motion-reduce:transition-none",
        open
          ? "grid-rows-[1fr] opacity-100 duration-350 ease-out"
          : "grid-rows-[0fr] opacity-0 duration-250 ease-in",
      )}
    >
      <div className={cn("min-h-0", !settled && "overflow-hidden")}>
        <div className="flex flex-col gap-1 pb-3">{children}</div>
      </div>
    </div>
  );
}

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** A stable id for an option's details, for the chevron's `aria-controls`. */
export const useDetailsId = () => `option-details-${useId()}`;

/** What a block of the setup page is given to draw itself as an option's row. */
export interface OptionRowControl {
  readonly open: boolean;
  readonly onToggle: () => void;
}
