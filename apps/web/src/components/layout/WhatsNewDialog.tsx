import { useEffect, useId, useRef } from "react";
import { t } from "@/i18n";
import type { Release } from "@/lib/release-notes";

interface WhatsNewDialogProps {
  /** The versions to show, newest first: the running one alone, or every one from the row */
  readonly releases: readonly Release[];
  /** Called once it has closed, by 知道了, Escape or a tap on the backdrop */
  readonly onClose: () => void;
  /** Where focus goes back to once it has closed */
  readonly returnFocus: () => HTMLElement | null;
}

/**
 * What a version changed, read once after an update or again from the settings' 更新内容 row
 * (ADR 0059). Built as `Modal` is, a native dialog, with its notes scrolling inside it when they
 * are taller than the screen and 知道了 kept at its foot. A read-only dialog is the organizer's
 * decision of 2026-12-02.
 */
export function WhatsNewDialog({ releases, onClose, returnFocus }: WhatsNewDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Read when it closes, without opening it again when the page passes a new function
  const close = useRef({ onClose, returnFocus });
  close.current = { onClose, returnFocus };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // Focus rests on the dialog itself, with no ring, rather than on its first control or its notes
    dialog.focus({ preventScroll: true });
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is the keyboard's way out; a tap on the backdrop is the pointer's
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        close.current.returnFocus()?.focus({ preventScroll: true });
        close.current.onClose();
      }}
      // A tap outside the content lands on the dialog itself: the backdrop
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-sm flex-col rounded-2xl border border-line bg-surface p-0 text-text outline-none backdrop:bg-black/60 open:flex"
    >
      <h2 id={titleId} className="px-4 pt-4 font-semibold">
        {t.shell.whatsNew.title}
      </h2>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
        {releases.map(({ version, notes }) => (
          <section key={version} className="mt-1 mb-3">
            <p className="text-xs text-muted">{t.shell.whatsNew.version(version)}</p>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm marker:text-muted">
              {notes.map((note, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a version's notes are a fixed text that never moves
                <li key={index}>{note}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="px-4 pt-2 pb-4">
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="min-h-12 w-full rounded-xl bg-accent font-semibold text-accent-text"
        >
          {t.shell.whatsNew.gotIt}
        </button>
      </div>
    </dialog>
  );
}
