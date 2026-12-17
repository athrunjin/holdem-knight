import { type SyntheticEvent, useEffect, useRef } from "react";
import { focusNow, returnFocus } from "./focus";

/**
 * A native dialog that is open for as long as it is in the page. Once it is gone, focus goes back
 * to what it was opened from: the browser does that for a dialog that is closed, and not for one
 * that is taken out of the page. Pass on the props to the `<dialog>`.
 */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    opener.current ??= focusNow();
    if (!dialog.open) dialog.showModal();
    return () => {
      // Still in the page in development, where React runs an effect twice
      if (!dialog.isConnected) returnFocus(opener.current);
    };
  }, []);

  return {
    ref,
    // Only its own close: React passes on that of a dialog opened from it, such as an info mark's
    onClose: (event: SyntheticEvent) => {
      if (event.target === event.currentTarget) onClose();
    },
  };
}
