import { useEffect, useState } from "react";

/**
 * Whether a page still waits on a read, for no longer than `ms` from when it is first waited on:
 * after that the page shows without it, and what the read brings arrives when it does. A read that
 * hangs, as one over a poor connection can for its full timeout, never holds the page.
 */
export function useHeldAtMost(waiting: boolean, ms: number): boolean {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!waiting || expired) return;
    const timer = window.setTimeout(() => setExpired(true), ms);
    return () => window.clearTimeout(timer);
  }, [waiting, expired, ms]);
  return waiting && !expired;
}
