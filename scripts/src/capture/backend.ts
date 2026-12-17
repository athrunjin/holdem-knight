/**
 * Which Supabase the dev server's pages sign in to. It is set when the server starts, from
 * `apps/web/.env.local`, so a server on this machine can still be on a project online: the capture
 * asks the server itself before it signs in, and lets its browser reach this machine only.
 */
import { assertLocalUrl, isLocalUrl } from "../local/guard";

/** The app's module that reads the address. Vite sends it with its settings on the first line. */
export const BACKEND_MODULE = "/src/data/supabase.ts";

function backendOf(module: string): unknown {
  const settings = /^import\.meta\.env = (\{.*?\});/m.exec(module)?.[1];
  if (settings === undefined) return undefined;
  try {
    return (JSON.parse(settings) as Record<string, unknown>).VITE_SUPABASE_URL;
  } catch {
    return undefined;
  }
}

/** Throws unless `module`, as the dev server sends it, has the app on the local Supabase. */
export function assertLocalBackend(module: string): void {
  const url = backendOf(module);
  if (typeof url !== "string" || url === "") {
    throw new Error(
      "The dev server names no Supabase to sign in to. Run `pnpm db:env`, then run this again.",
    );
  }
  assertLocalUrl(url);
}

/** Whether a request of the page's stays here: the app's own origins, the local Supabase, or data. */
export function staysOnThisMachine(url: string): boolean {
  if (isLocalUrl(url)) return true;
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  if (protocol === "data:" || protocol === "blob:") return true;
  return protocol === "http:" && hostname.endsWith(".localhost");
}
