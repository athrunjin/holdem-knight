import { useState } from "react";

const KEY = "game.detailed";
/** Games stay in the list for good, so only the latest are kept. */
const KEPT = 50;

/** The games 详细模式 was left on in, the latest first. */
function keptGames(): readonly string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    // Storage that is switched off or holds something unreadable counts as nothing kept
    return [];
  }
}

/**
 * Whether a game's table has 详细模式 on, as this browser last left it there. Off to begin with:
 * folded cards already show what each player owes, behind 含费.
 */
export function useDetailedGame(gameId: string) {
  const [on, setOn] = useState(() => keptGames().includes(gameId));

  function change(next: boolean) {
    setOn(next);
    // Read again, since another tab may have written it meanwhile
    const others = keptGames().filter((id) => id !== gameId);
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify((next ? [gameId, ...others] : others).slice(0, KEPT)),
      );
    } catch {
      // Without storage the switch still holds until the page is left
    }
  }

  return [on, change] as const;
}
