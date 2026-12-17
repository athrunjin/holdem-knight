import { type FocusEvent, type KeyboardEvent, useEffect, useRef } from "react";
import { moveFocus } from "./focus";

/** Marks what stands beside an option in its line, such as a button that deletes it. */
export const BESIDE = "data-menu-beside";

const ITEM = "[role^=menuitem]:not(:disabled)";

interface MenuState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** False while the list is in the page and not yet placed, when nothing in it can have focus */
  readonly ready?: boolean;
}

/**
 * The keys and the focus of a line that opens a list of options under it, as in the ARIA practices
 * for a menu button. Opened, focus goes to the choice in force, or else to the first option. Up and
 * down go over the options and round the ends, Home and End to the first and the last, left and
 * right to what stands beside an option and back. Escape closes the list and nothing around it, and
 * so does moving focus out of it.
 */
export function useMenu({ open, setOpen, ready = true }: MenuState) {
  const line = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = (extra = "") => [
    ...(list.current?.querySelectorAll<HTMLElement>(`${ITEM}${extra}`) ?? []),
  ];
  const options = () => items(`:not([${BESIDE}])`);

  const focusFirst = () =>
    moveFocus(
      options().find(
        (item) => item.role === "menuitemradio" && item.getAttribute("aria-checked") === "true",
      ) ?? options()[0],
    );

  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each time it opens
  useEffect(() => {
    if (open && ready) focusFirst();
  }, [open, ready]);

  /** Puts the list away, with focus on its line again. */
  const close = () => {
    setOpen(false);
    moveFocus(line.current, true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (!open) {
      if (key !== "ArrowDown" && key !== "ArrowUp") return;
      event.preventDefault();
      // As a tap on it does, which knows whether the list may open
      line.current?.click();
      return;
    }
    if (key === "Escape") {
      // Kept from a dialog or a panel around the line, which would close with it
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const to = target(key);
    if (to === undefined) return;
    event.preventDefault();
    moveFocus(to);
  };

  /** Where a key goes from what has focus. Missing for a key that goes nowhere. */
  const target = (key: string): HTMLElement | undefined => {
    const all = options();
    const now = document.activeElement;
    if (key === "Home") return all[0];
    if (key === "End") return all.at(-1);
    // The option whose line this is in, and everything in that line
    const inLine = items().filter((item) => item.parentElement === now?.parentElement);
    if (key === "ArrowLeft" || key === "ArrowRight") {
      if (now?.parentElement === list.current) return;
      const at = inLine.indexOf(now as HTMLElement);
      return at < 0 ? undefined : inLine[at + (key === "ArrowRight" ? 1 : -1)];
    }
    if (key !== "ArrowDown" && key !== "ArrowUp") return;
    const at = all.findIndex(
      (item) => item === now || (now?.hasAttribute(BESIDE) && inLine.includes(item)),
    );
    if (at < 0) return key === "ArrowDown" ? all[0] : all.at(-1);
    return all[(at + (key === "ArrowDown" ? 1 : -1) + all.length) % all.length];
  };

  const onBlur = (event: FocusEvent) => {
    const to = event.relatedTarget;
    if (!open || !(to instanceof Node) || event.currentTarget.contains(to)) return;
    // Safari gives a tapped button no focus, and puts it on something around the list instead
    if (!to.contains(event.currentTarget)) setOpen(false);
  };

  return { line, list, close, frame: { onKeyDown, onBlur } };
}
