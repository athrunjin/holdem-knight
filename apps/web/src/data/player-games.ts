/**
 * The account's own games in other hosts' spaces: the copies of the games played by the records
 * assigned to it and confirmed (ADR 0055, 0056, 0058).
 *
 * They are read online only, as the assignments are. They are no part of the account's books: not
 * in the `Repository`, not on the device and not in a backup, so a read that fails never stops the
 * books opening, and 我的 then shows the account's own games alone.
 */
import type { PlayerGameView } from "@holdem-knight/core";
import { queryOptions, useQuery } from "@tanstack/react-query";

import { booksInUse, useBooks } from ".";
import { ASSIGNMENTS_KEY, freshUnlessUnknown, known, READ, useMyAssignments } from "./assignments";
import { playerGameViewSchema } from "./backup";
import { keptAccount, useSession } from "./session";
import { supabase } from "./supabase";
import { isOnline } from "./sync";

/** As many copies as one request reads, as the repositories page their reads. */
const PAGE = 1000;

/**
 * The key of the copies of these spaces for this account. It starts with the assignments', so a
 * change to an assignment, which refetches those, reads the copies again too.
 */
export const playerGamesKey = (userId: string, spaces: readonly string[]) =>
  [...ASSIGNMENTS_KEY, "games", userId, spaces.join(",")] as const;

/**
 * How much one host's copies may make the account take in, on the reading side: a copy over any of
 * these is left out as one that does not parse. A real game never comes near them.
 */
export const COPY_LIMITS = {
  /** Copies read in one call, of every space together */
  rows: 5000,
  /** Entries of the player's record in one game */
  record: 2000,
  /** Charges, wage rates of the time at the table, transfers and charges let off */
  charges: 200,
  wageParts: 200,
  transfers: 500,
  waived: 200,
  /** Characters of any text in a copy, such as a name */
  text: 200,
} as const;

const longerThan = (value: unknown, limit: number) => Array.isArray(value) && value.length > limit;

/** Whether any text in a value, however deep, is longer than the limit. */
function hasLongText(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return value.length > COPY_LIMITS.text;
  // A copy is a few levels deep; anything deeper is not one
  if (depth > 8) return true;
  if (Array.isArray(value)) return value.some((item) => hasLongText(item, depth + 1));
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).some(
      ([key, item]) => key.length > COPY_LIMITS.text || hasLongText(item, depth + 1),
    );
  }
  return false;
}

/** Whether a copy as read stays within `COPY_LIMITS`. */
export function withinLimits(data: unknown): boolean {
  if (typeof data !== "object" || data === null) return false;
  const copy = data as Record<string, unknown>;
  const status = copy.chargeStatus as Record<string, unknown> | undefined;
  return !(
    longerThan(copy.record, COPY_LIMITS.record) ||
    longerThan(copy.charges, COPY_LIMITS.charges) ||
    longerThan(status?.wageParts, COPY_LIMITS.wageParts) ||
    longerThan(copy.transfers, COPY_LIMITS.transfers) ||
    longerThan(copy.waived, COPY_LIMITS.waived) ||
    hasLongText(data)
  );
}

/** One row of the copies as read: where it is filed, and the copy. */
export interface CopyRow {
  readonly organizer_id: string;
  readonly game_id: string;
  readonly player_id: string;
  readonly data: unknown;
}

/**
 * The copies that may be taken in, in the order read; any other is left out, and the rest kept:
 * one of a space not asked for, one whose own IDs are not those it is filed under, one over the
 * limits, and one that does not parse.
 */
export function parsedCopies(
  rows: readonly CopyRow[],
  spaces: readonly string[],
): PlayerGameView[] {
  const asked = new Set(spaces);
  return rows.flatMap((row) => {
    if (!asked.has(row.organizer_id) || !withinLimits(row.data)) return [];
    const parsed = playerGameViewSchema.safeParse(row.data);
    if (!parsed.success) return [];
    const copy = parsed.data as PlayerGameView;
    const filed =
      copy.organizerId === row.organizer_id &&
      copy.gameId === row.game_id &&
      copy.playerId === row.player_id;
    return filed ? [copy] : [];
  });
}

type Read = { readonly copies: PlayerGameView[] } | { readonly failed: true };

/**
 * Every copy the account may read in these spaces, page by page, up to `COPY_LIMITS.rows`. Only
 * ever asked for these spaces, which are never the account's own: without the filter, the policy
 * that lets an owner keep the copies of their own space would answer with every copy of it.
 */
async function readCopies(spaces: readonly string[]): Promise<Read> {
  if (!supabase || spaces.length === 0) return { failed: true };
  if (!isOnline()) return { failed: true };
  const rows: CopyRow[] = [];
  try {
    for (let from = 0; from < COPY_LIMITS.rows; from += PAGE) {
      const { data, error } = await supabase
        .from("player_game_views")
        .select("organizer_id, game_id, player_id, data")
        .in("organizer_id", spaces)
        .order("organizer_id")
        .order("game_id")
        .order("player_id")
        .range(from, Math.min(from + PAGE, COPY_LIMITS.rows) - 1);
      if (error) return { failed: true };
      rows.push(...(data as CopyRow[]));
      if (data.length < PAGE) break;
    }
    return { copies: parsedCopies(rows, spaces) };
  } catch {
    // The request never got through
    return { failed: true };
  }
}

/**
 * The copies of these spaces, or where the read gets no answer, what was read before, or `null`
 * where nothing was, meaning not known.
 */
export const playerGamesQuery = (userId: string, spaces: readonly string[]) =>
  queryOptions({
    queryKey: playerGamesKey(userId, spaces),
    staleTime: freshUnlessUnknown,
    queryFn: async ({ client, queryKey }): Promise<readonly PlayerGameView[] | null> => {
      const read = await readCopies(spaces);
      return "failed" in read ? known(client, queryKey) : read.copies;
    },
  });

/**
 * The spaces the account owns as far as this device knows: the one of the books in use, where they
 * are an account's, and the one kept for the account. Its copies are never read as a player's.
 */
export function ownSpaces(userId: string | undefined): Set<string> {
  const own = new Set<string>();
  const books = booksInUse();
  if (books.mode === "account") own.add(books.organizerId);
  const kept = userId === undefined ? undefined : keptAccount(userId);
  if (kept) own.add(kept.spaceId);
  return own;
}

/**
 * The spaces of the assignments the account has confirmed, oldest first, as `my_assignments`
 * lists them, never one of its own. Empty while they are not known.
 */
export function confirmedSpaces(
  assignments: readonly { readonly spaceId: string; readonly status: string }[] | null | undefined,
  own: ReadonlySet<string>,
): string[] {
  return (assignments ?? [])
    .filter((a) => a.status === "confirmed" && !own.has(a.spaceId))
    .map((a) => a.spaceId);
}

/**
 * The copies of the account's games in the spaces of its confirmed assignments. For no account,
 * where the app cannot sign in, and with no confirmed assignment known, the query does not run.
 * `null` is not known.
 */
export function usePlayerGames() {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : undefined;
  // Read again as the books in use change, which can change the account's own space
  useBooks();
  const { data: assignments } = useMyAssignments();
  const spaces = confirmedSpaces(assignments, ownSpaces(userId));
  return useQuery({
    ...playerGamesQuery(userId ?? "", spaces),
    ...READ,
    enabled: supabase !== null && userId !== undefined && spaces.length > 0,
  });
}
