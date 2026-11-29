import { type ReactNode, useEffect, useRef } from "react";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";

/** How long a line takes to leave a list, in milliseconds (the guide's motion table). */
export const LEAVE_MS = 350;

/**
 * Something of no fixed height opened in place by its grid row: 350ms ease-out, closing the same
 * way backward in 250ms ease-in, with what is under it moving along. Shown open from the start, it
 * does not play.
 */
export function InPlace({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] motion-reduce:transition-none",
        open
          ? "grid-rows-[1fr] opacity-100 duration-350 ease-out"
          : "grid-rows-[0fr] opacity-0 duration-250 ease-in",
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * A line on its way out of a list: it closes up and moves off to the right as it fades (350ms
 * ease-in), as a transfer confirmed as done does.
 */
export function Leaving({
  leaving,
  className,
  children,
}: {
  leaving: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      inert={leaving}
      className={cn(
        "grid transition-[grid-template-rows,opacity,translate] duration-350 ease-in motion-reduce:transition-none",
        leaving ? "translate-x-8 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/**
 * A step back that loses access, confirmed in place under the line it was asked from: what it
 * means in one muted sentence, then 返回 at the left and the step itself at the right, tinted red.
 * While it runs both are dimmed; a failure says so in gold over them.
 */
export function StepBack({
  id,
  open,
  note,
  confirmLabel,
  working,
  failure,
  onBack,
  onConfirm,
}: {
  id: string;
  open: boolean;
  note: string;
  confirmLabel: string;
  working: boolean;
  failure: string | undefined;
  onBack: () => void;
  onConfirm: () => void;
}) {
  return (
    <InPlace open={open}>
      <div id={id} className="pb-3">
        <p className="text-sm text-muted">{note}</p>
        {failure !== undefined && (
          <p role="alert" className="mt-2 text-sm text-highlight">
            {failure}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={working}
            onClick={onBack}
            className="min-h-12 rounded-xl border border-line px-2 text-sm font-medium disabled:opacity-60"
          >
            {t.common.back}
          </button>
          <button
            type="button"
            disabled={working}
            onClick={onConfirm}
            className="min-h-12 rounded-xl border border-loss px-2 text-sm font-medium text-loss disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </InPlace>
  );
}

/** Calls back each time the connection comes back, as to clear a line that said it was needed. */
export function useOnlineAgain(onOnline: () => void) {
  const latest = useRef(onOnline);
  latest.current = onOnline;
  useEffect(() => {
    const online = () => latest.current();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
}

/** A record's name with its number where it has one, as 阿杰 #0001. */
export const recordLabel = (name: string, number: string | undefined) =>
  number === undefined ? name : `${name} ${number}`;
