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

import { ASSIGNMENTS_KEY, freshUnlessUnknown, known, READ, useMyAssignments } from "./assignments";
import { playerGameViewSchema } from "./backup";
import { useSession } from "./session";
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

/** The copies that parse, in the order read: one that does not is left out, and the rest kept. */
export function parsedCopies(rows: readonly { readonly data: unknown }[]): PlayerGameView[] {
  return rows.flatMap(({ data }) => {
    const parsed = playerGameViewSchema.safeParse(data);
    return parsed.success ? [parsed.data as PlayerGameView] : [];
  });
}

type Read = { readonly copies: PlayerGameView[] } | { readonly failed: true };

/**
 * Every copy the account may read in these spaces, page by page. Only ever asked for these spaces:
 * without the filter, the policy that lets an owner keep the copies of their own space would
 * answer with every copy of it.
 */
async function readCopies(spaces: readonly string[]): Promise<Read> {
  if (!supabase || spaces.length === 0) return { failed: true };
  if (!isOnline()) return { failed: true };
  const rows: { data: unknown }[] = [];
  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("player_game_views")
        .select("organizer_id, data")
        .in("organizer_id", spaces)
        .order("organizer_id")
        .order("game_id")
        .order("player_id")
        .range(from, from + PAGE - 1);
      if (error) return { failed: true };
      rows.push(...data);
      if (data.length < PAGE) return { copies: parsedCopies(rows) };
    }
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
 * The spaces of the assignments the account has confirmed, oldest first, as `my_assignments`
 * lists them. Empty while they are not known.
 */
export function confirmedSpaces(
  assignments: readonly { readonly spaceId: string; readonly status: string }[] | null | undefined,
): string[] {
  return (assignments ?? []).filter((a) => a.status === "confirmed").map((a) => a.spaceId);
}

/**
 * The copies of the account's games in the spaces of its confirmed assignments. For no account,
 * where the app cannot sign in, and with no confirmed assignment known, the query does not run.
 * `null` is not known.
 */
export function usePlayerGames() {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : undefined;
  const { data: assignments } = useMyAssignments();
  const spaces = confirmedSpaces(assignments);
  return useQuery({
    ...playerGamesQuery(userId ?? "", spaces),
    ...READ,
    enabled: supabase !== null && userId !== undefined && spaces.length > 0,
  });
}
