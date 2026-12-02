import { useRef, useState } from "react";
import { type UpdateState, useAppUpdate, useUpdateCheck } from "@/components/layout/app-update";
import { devUpdateState, devWhatsNew } from "@/components/layout/app-update.dev";
import { WhatsNewDialog } from "@/components/layout/WhatsNewDialog";
import { useOnline } from "@/data";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { type Release, releases } from "@/lib/release-notes";

/** What the row says of a state, at its right: nothing before a check */
function stateText(state: UpdateState): string {
  const text = t.me.update;
  switch (state) {
    case "idle":
      return "";
    case "checking":
      return text.checking;
    case "latest":
      return text.latest;
    case "available":
      return text.available;
    case "offline":
      return text.offline;
    case "failed":
      return text.failed;
  }
}

/**
 * The 版本更新 row of the settings' 关于 card (ADR 0059), built as the 同步 row is: the label with
 * the running version under it, the state of a check at the right, and one gold button that checks,
 * or refreshes once a new version waits.
 */
export function UpdateRow({ className }: { className?: string }) {
  const update = useAppUpdate();
  const online = useOnline();
  const check = useUpdateCheck(update, online);
  // The dev server finds no real update: the review forces the states it cannot reach
  const forced = import.meta.env.DEV ? devUpdateState(window.location.search) : undefined;
  const state = forced ?? check.state;
  const shown = forced !== undefined || check.shown;
  const available = state === "available";

  return (
    <div className={cn("flex items-start gap-3 px-4", className)}>
      {/* The state gives way under the label before the button shrinks, and starts under it; the
          button stays on the first line */}
      <div className="flex min-h-12 min-w-0 flex-1 flex-wrap content-center items-center gap-x-3 py-1">
        <div className="shrink-0 grow">
          <p className="font-medium">{t.me.update.title}</p>
          <p className="text-xs text-muted tabular-nums">{__APP_VERSION__}</p>
        </div>
        <p role="status" className="text-sm text-muted">
          {shown ? stateText(state) : ""}
        </p>
      </div>
      {/* One button whatever the state, so focus stays on it as its words change */}
      <button
        type="button"
        // Dimmed but still focusable while checking, so focus stays on it as its words change; a
        // tap meanwhile does nothing, as a check under way is not asked again
        aria-disabled={state === "checking"}
        onClick={state === "checking" ? undefined : available ? update.refresh : check.check}
        className="-mr-2 mt-0.5 min-h-11 shrink-0 rounded-lg px-2 text-sm font-medium text-highlight aria-disabled:opacity-60"
      >
        {available ? t.common.refresh : t.me.update.check}
      </button>
    </div>
  );
}

/**
 * The 更新内容 row under it: opens the dialog of what each version changed, the running one first.
 * It opens a dialog, not a page, so it has no chevron.
 */
export function WhatsNewRow({ className }: { className?: string }) {
  const [open, setOpen] = useState<readonly Release[] | undefined>(() =>
    import.meta.env.DEV ? devWhatsNew(window.location.search) : undefined,
  );
  const button = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(releases())}
        className={cn("flex min-h-12 w-full items-center px-4 text-left font-medium", className)}
      >
        {t.me.update.whatsNew}
      </button>
      {open && (
        <WhatsNewDialog
          releases={open}
          onClose={() => setOpen(undefined)}
          returnFocus={() => button.current}
        />
      )}
    </>
  );
}
