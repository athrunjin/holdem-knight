import { parseChips } from "@holdem-knight/core";
import { useRef, useState } from "react";
import { breakable } from "@/lib/chips";
import { cn } from "@/lib/cn";
import { selectOnFocus } from "@/lib/number-input";

interface StackFieldProps {
  chips: number;
  label: string;
  className?: string | false;
  /** A new stack, once it is typed and left. Not called when it is unchanged or not a number */
  onCommit: (chips: number) => void;
}

/**
 * A stack on a card, typed over where it stands: a tap selects it, and leaving the field or 完成
 * saves it. Escape, or anything that is not a whole number, leaves it as it was.
 *
 * A field keeps its text on one line, and its column is sized for six digits, so until it is typed
 * in the stack is drawn over it, where seven digits take two lines as they do on the settlement page.
 * While it is typed in, the field is 4px wider, which is what seven digits need on one.
 */
export function StackField({ chips, label, className, onCommit }: StackFieldProps) {
  const [draft, setDraft] = useState<string>();
  const cancelled = useRef(false);
  const figure = chips.toLocaleString("zh-CN");

  function commit() {
    const next = draft === undefined ? null : parseChips(draft);
    if (!cancelled.current && next !== null && next !== chips) onCommit(next);
    cancelled.current = false;
    setDraft(undefined);
  }

  return (
    <div className={cn("relative rounded-md text-center tabular-nums", className)}>
      <input
        type="text"
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={label}
        value={draft ?? figure}
        onFocus={(event) => {
          setDraft(String(chips));
          selectOnFocus(event.currentTarget);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") cancelled.current = true;
          if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
        }}
        onBlur={commit}
        className={cn(
          "block min-h-11 w-full min-w-0 rounded-md bg-transparent text-center outline-none focus:-ml-1 focus:w-[calc(100%+0.25rem)] focus:bg-bg focus:ring-1 focus:ring-highlight",
          draft === undefined && "text-transparent",
        )}
      />
      {draft === undefined && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid place-items-center leading-tight [overflow-wrap:anywhere]"
        >
          {breakable(figure)}
        </span>
      )}
    </div>
  );
}
