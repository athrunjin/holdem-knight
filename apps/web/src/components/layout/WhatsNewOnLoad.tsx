import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useBooks } from "@/data";
import { type Release, runningRelease } from "@/lib/release-notes";
import { NOT_OVER, readSeen, storeSeen, whatsNewOnLoad } from "@/lib/whats-new";
import { WhatsNewDialog } from "./WhatsNewDialog";

/**
 * Opens what the running version changed once after an update (ADR 0059). It is decided once a
 * load, as soon as the books have opened or stopped: over a sign-in page, books that cannot be
 * read or wait for an agreement, or another open dialog, nothing is shown or kept, and the next
 * load decides again. A first install keeps the version without a word.
 */
export function WhatsNewOnLoad() {
  const books = useBooks();
  const pathname = useLocation({ select: (location) => location.pathname });
  const [shown, setShown] = useState<Release>();
  const decided = useRef(false);

  useEffect(() => {
    // Whether the books open or stop is known in a moment: the decision waits for it
    if (decided.current || books.status === "opening") return;
    decided.current = true;
    const release = runningRelease();
    const action = whatsNewOnLoad({
      stored: readSeen(),
      running: __APP_VERSION__,
      hasNotes: release !== undefined,
      blocked:
        NOT_OVER.has(pathname) ||
        books.status !== "open" ||
        document.querySelector("dialog[open]") !== null,
    });
    if (action === "store") storeSeen(__APP_VERSION__);
    if (action === "show") setShown(release);
  }, [books.status, pathname]);

  if (!shown) return null;
  return (
    <WhatsNewDialog
      releases={[shown]}
      onClose={() => {
        storeSeen(__APP_VERSION__);
        setShown(undefined);
      }}
      returnFocus={() => document.querySelector("main")}
    />
  );
}
