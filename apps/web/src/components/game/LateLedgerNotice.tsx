import {
  chipsToCents,
  type Game,
  type LedgerEvent,
  reviseGame,
  type SettlementHurdle,
} from "@holdem-knight/core";
import { useState } from "react";
import { useSaveSettlement } from "@/data/summaries";
import { t } from "@/i18n";
import { formatGameMoney } from "@/lib/currency";
import { ReviseStep } from "./ReviseStep";

function reason({ chipRatio, currency }: Game, hurdle: SettlementHurdle, nameOf: NameOf) {
  const text = t.gamePages.settlement.lateLedger;
  if (hurdle.kind === "seated") {
    const { playerIds } = hurdle;
    return text.seated(playerIds.length, playerIds.map(nameOf).join(t.common.listSeparator));
  }
  const amount = formatGameMoney(chipsToCents(Math.abs(hurdle.chips), chipRatio), currency);
  return hurdle.chips > 0 ? text.over(amount) : text.short(amount);
}

type NameOf = (playerId: string) => string;

/**
 * In place of a settled game's results where its books no longer give any: what came into its
 * ledger since, from a backup or another device, left chips over or short or a player at the
 * table. The only way on is to open the results again, so the button is here. Until they are opened,
 * reports keep what was last confirmed (ADR 0049).
 */
export function LateLedgerNotice({
  game,
  events,
  hurdle,
  nameOf,
}: {
  game: Game;
  events: readonly LedgerEvent[];
  hurdle: SettlementHurdle;
  nameOf: NameOf;
}) {
  const saveGame = useSaveSettlement(events);
  const [asking, setAsking] = useState(false);
  const marked = (game.doneTransfers ?? []).length > 0;

  function revise() {
    setAsking(false);
    saveGame.mutate(reviseGame(game));
  }

  return (
    <>
      <div role="status" className="rounded-xl border border-highlight bg-surface p-4">
        <p className="text-pretty">{reason(game, hurdle, nameOf)}</p>
        <button
          type="button"
          disabled={saveGame.isPending}
          onClick={() => (marked ? setAsking(true) : revise())}
          className="mt-3 min-h-12 w-full rounded-xl border border-line px-4 font-medium disabled:opacity-60"
        >
          {t.gamePages.settlement.editResult}
        </button>
        {saveGame.isError && (
          <p role="alert" className="mt-2 text-sm text-highlight">
            {t.common.couldntSaveTryAgain}
          </p>
        )}
      </div>
      {/* Beside the card, so that a screen reader does not read the question as news of it too */}
      {asking && <ReviseStep onConfirm={revise} onClose={() => setAsking(false)} />}
    </>
  );
}
