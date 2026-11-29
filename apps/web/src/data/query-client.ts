import { QueryClient } from "@tanstack/react-query";

/**
 * What the app has read, kept for the pages that show it. Requests are never paused for being
 * offline: both a guest's books and an account's are read from the device (ADR 0054), and what
 * still goes to the account fails and says so rather than wait.
 */
/** How long what was read is taken as current before it is read again, in milliseconds */
export const FRESH_MS = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: FRESH_MS, retry: 2, networkMode: "always" },
    mutations: { networkMode: "always" },
  },
});
