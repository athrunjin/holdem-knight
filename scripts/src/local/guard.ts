/**
 * The one way these tools reach a Supabase: the local stack the CLI runs, read from the CLI as
 * `@holdem-knight/db/local` reads it, and refused unless it listens on this machine. Production has
 * real users, so no address is taken from an argument or an `.env` file.
 */
import { adminClient, appClient, localStack } from "@holdem-knight/db/local";
import type { SupabaseClient } from "@supabase/supabase-js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Whether an API address is on this machine: `localhost`, `127.0.0.1` or `[::1]`, over http(s). */
export function isLocalUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  // No user or password in the address, which could hide where it really goes
  if (parsed.username !== "" || parsed.password !== "") return false;
  return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
}

export class NotLocalError extends Error {
  override readonly name = "NotLocalError";
}

/** Throws unless the address is the local stack's; nothing is to be written before this passes. */
export function assertLocalUrl(url: string): void {
  if (!isLocalUrl(url)) {
    throw new NotLocalError(
      `Refusing to touch ${url}: these tools only run against the local Supabase (localhost, 127.0.0.1 or [::1]).`,
    );
  }
}

export interface LocalClients {
  readonly url: string;
  readonly publicKey: string;
  /** A client as the app has one, signed in or not: row-level security applies */
  readonly app: () => SupabaseClient;
  /** Only for making the seed's accounts and deleting them */
  readonly admin: SupabaseClient;
}

/** The local stack's clients, once its address has passed the guard. */
export function localClients(): LocalClients {
  const stack = localStack();
  assertLocalUrl(stack.url);
  return {
    url: stack.url,
    publicKey: stack.publicKey,
    app: () => appClient(stack),
    admin: adminClient(stack),
  };
}
