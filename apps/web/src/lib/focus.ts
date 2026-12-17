/** Whether the last thing done on the page was done by a key, and not by a finger or a mouse. */
let byKey = false;
/** The last button or link activated. A tap on one gives it focus in Chrome, and not in Safari. */
let activated: HTMLElement | null = null;

if (typeof document !== "undefined") {
  document.addEventListener("keydown", () => (byKey = true), true);
  document.addEventListener("pointerdown", () => (byKey = false), true);
  document.addEventListener(
    "click",
    ({ target }) => {
      activated =
        target instanceof Element
          ? target.closest<HTMLElement>("button, a[href], [role=button]")
          : null;
    },
    true,
  );
}

/**
 * Moves focus as part of something the page does itself, such as closing a dialog. After a tap
 * nothing shows it: no ring is drawn and nothing scrolls. `still` keeps the page from scrolling
 * after a key too.
 */
export function moveFocus(element: HTMLElement | null | undefined, still = false) {
  element?.focus({ preventScroll: still || !byKey, focusVisible: byKey });
}

/**
 * What has focus now, for a dialog that opens over it to give it back to: where a tap left focus
 * on something around the button it was on, that button.
 */
export function focusNow(): HTMLElement | null {
  const active = document.activeElement;
  if (activated?.isConnected && active?.contains(activated)) return activated;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

/** Gives focus back to `element`, unless the page has put it somewhere else meanwhile. */
export function returnFocus(element: HTMLElement | null) {
  const active = document.activeElement;
  if (active && active !== document.body) return;
  if (element?.isConnected) moveFocus(element, true);
}
