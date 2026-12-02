import { Lock } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { booksInUse, useOnline } from "@/data";
import { NOTHING_SET_ASIDE, type SetAsideReader, type SetAsideState } from "@/data/set-aside";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { type UpdateState, useAppUpdate, useUpdateCheck } from "./app-update";
import { devUpdateState } from "./app-update.dev";
import { TopAlert } from "./SyncStatus";

/** What a check says beside the button, as the settings' 版本更新 row says it: nothing before one */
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
 * The notice itself: that the device needs an update, why, and one gold button that checks for
 * the update as the settings' row does, or refreshes once a new version waits.
 */
function UpdateNotice() {
  const update = useAppUpdate();
  const online = useOnline();
  const check = useUpdateCheck(update, online);
  // The dev server finds no real update: the review forces the states it cannot reach
  const forced = import.meta.env.DEV ? devUpdateState(window.location.search) : undefined;
  const state = forced ?? check.state;
  const shown = forced !== undefined || check.shown;
  const available = state === "available";
  const text = t.shell.setAside;

  return (
    // Told as it opens, as the refusal alert above it is
    <div role="alert" className="rounded-xl border border-line bg-surface px-4 pt-3 pb-1 text-sm">
      <p className="font-medium text-highlight">{text.heading}</p>
      {/* No last line of one or two characters */}
      <p className="mt-0.5 text-pretty text-muted">{text.body}</p>
      <div className="mt-2 flex items-center justify-end gap-3">
        <p role="status" className="min-w-0 flex-1 text-xs text-muted">
          {shown ? stateText(state) : ""}
        </p>
        {/* One button whatever the state, so focus stays on it as its words change */}
        <button
          type="button"
          aria-disabled={state === "checking"}
          onClick={state === "checking" ? undefined : available ? update.refresh : check.check}
          className="-mr-2 min-h-11 shrink-0 rounded-xl px-4 font-medium text-highlight aria-disabled:opacity-60"
        >
          {available ? t.common.refresh : text.check}
        </button>
      </div>
    </div>
  );
}

/**
 * What is set aside in the books in use (ADR 0061), or undefined until it is first read, so a page
 * can wait for it as it waits for its records and never shows a locked game as editable for a
 * moment. Outside the books, nothing is set aside.
 */
const SetAsideContext = createContext<SetAsideState | undefined>(NOTHING_SET_ASIDE);

/** The reader of what the books in use set aside: an account's books on this device have one. */
function readerInUse(): SetAsideReader | undefined {
  return (booksInUse().repository as { readonly setAside?: SetAsideReader }).setAside;
}

/**
 * Reads what the books in use set aside, live, for the pages under it. `BooksGate` places it once
 * per set of books, so what was read from one set is never shown for another.
 */
export function SetAsideProvider({ children }: { children: ReactNode }) {
  // A guest's books set nothing aside, known at once
  const [state, setState] = useState<SetAsideState | undefined>(() =>
    readerInUse() ? undefined : NOTHING_SET_ASIDE,
  );
  useEffect(() => {
    const reader = readerInUse();
    if (!reader) return;
    // Where it cannot be read, nothing is taken as set aside: the writes are refused below anyway
    reader.read().then(setState, () => setState(NOTHING_SET_ASIDE));
    return reader.watch(setState);
  }, []);
  return <SetAsideContext value={state}>{children}</SetAsideContext>;
}

/** What the books in use set aside, or undefined until it is first read. */
function useSetAsideRead(): SetAsideState | undefined {
  return use(SetAsideContext);
}

/** What the books in use set aside, taking nothing as set aside until it is read. */
export function useSetAsideNow(): SetAsideState {
  return useSetAsideRead() ?? NOTHING_SET_ASIDE;
}

/**
 * Whether a game is read-only on this device because it holds records from a newer version, or
 * cannot be read at all: undefined until that is known.
 */
export function useGameLocked(gameId: string): boolean | undefined {
  return useSetAsideRead()?.blocked.has(gameId);
}

/**
 * The update notice at the top of every page of an account's books (ADR 0061), while the last pull
 * set aside records a newer version wrote. It sits under the refusal alert where both show, and
 * opens and closes as that alert does. Nothing for a guest, whose books set nothing aside.
 */
export function SetAsideNotice() {
  const { any } = useSetAsideNow();
  // Once seen, it stays drawn while it closes
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (any) setSeen(true);
  }, [any]);

  if (!seen) return null;
  return (
    <TopAlert open={any}>
      <UpdateNotice />
    </TopAlert>
  );
}

/** The line under a locked game's header, on each of its pages. */
export function LockedGameLine({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-xl border border-line px-4 py-3 text-sm text-muted",
        className,
      )}
    >
      <Lock className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <span className="min-w-0">{t.shell.setAside.lockedGame}</span>
    </p>
  );
}
