import type { Charge, Game } from "@holdem-knight/core";
import { useState } from "react";
import { InfoButton } from "@/components/InfoButton";
import { Modal } from "@/components/insurance/Modal";
import { t } from "@/i18n";
import { CHARGE_CLOCK_RULE, chargeRuleSections, gameRuleLines, oddsText } from "@/lib/charges";

interface GameRulesProps {
  game: Pick<Game, "insurance" | "wage" | "tableFee" | "rake" | "currency">;
  charges: readonly Charge[];
}

/** Whether the game has any rule worth listing: insurance, a table fee, wages or rake. */
export function hasGameRules(game: Pick<Game, "insurance" | "wage" | "tableFee" | "rake">) {
  return Boolean(game.insurance || game.tableFee || game.wage || game.rake);
}

/** The whole odds table, by outs. */
function OddsTable({ odds, onClose }: { odds: readonly number[]; onClose: () => void }) {
  return (
    <Modal title={t.common.oddsTable} onClose={onClose}>
      <ul className="grid grid-cols-3 gap-x-2 gap-y-1 text-sm tabular-nums">
        {odds.map((hundredths, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: each place is that many outs
          <li key={i}>{oddsText(i + 1, hundredths)}</li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">{t.game.gameRules.outsFirstThenTheOdds}</p>
      <button
        type="button"
        onClick={onClose}
        className="mt-3 min-h-11 w-full rounded-xl border border-line font-medium"
      >
        {t.common.close}
      </button>
    </Modal>
  );
}

/**
 * The game's insurance, wages, table fee and rake in brief, in plain lines. Insurance shows a few odds
 * on a second row, with the whole table behind the dots.
 */
export function GameRules({ game, charges }: GameRulesProps) {
  const [showingOdds, setShowingOdds] = useState(false);
  const lines = gameRuleLines(game, charges, game.currency);

  return (
    <dl className="text-xs">
      {lines.map(({ label, rows, oddsHundredths }) => (
        <div key={label} className="flex gap-2 pb-1">
          <dt className="shrink-0 text-muted">{label}</dt>
          <dd className="min-w-0">
            {rows.map((items, row) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows are fixed places
              <div key={row} className="flex flex-wrap items-center gap-x-2">
                {/* Each setting stays whole when the row wraps */}
                {items.map((item) => (
                  <span key={item} className="whitespace-nowrap">
                    {item}
                  </span>
                ))}
                {oddsHundredths && row === rows.length - 1 && (
                  <button
                    type="button"
                    aria-label={t.game.gameRules.fullOddsTable}
                    onClick={() => setShowingOdds(true)}
                    className="relative -my-1 px-1 font-semibold tracking-widest text-highlight after:absolute after:-inset-x-2.5 after:-inset-y-3.5"
                  >
                    ···
                  </button>
                )}
              </div>
            ))}
          </dd>
        </div>
      ))}
      {showingOdds && game.insurance && (
        <OddsTable odds={game.insurance.oddsHundredths} onClose={() => setShowingOdds(false)} />
      )}
    </dl>
  );
}

/**
 * A game's settings to read only, as the settlement page shows them under its header once the
 * settings icon is tapped: the rules in brief, or that there are none, and the charges' rules
 * behind the (i) where it has any. A player's page of the game shows the same.
 */
export function GameRulesPanel({
  game,
  charges,
  none = t.gamePages.settlement.thisGameHasNoInsuranceDealer,
}: GameRulesProps & {
  /** What it says for a game with no rule to list. */
  none?: string;
}) {
  const ruleSections = chargeRuleSections(game, game.currency);
  return (
    <section
      aria-label={t.common.settings}
      className="mb-3 flex items-start justify-between gap-2 rounded-xl border border-line bg-surface px-3 pt-2 pb-1"
    >
      {hasGameRules(game) ? (
        <GameRules game={game} charges={charges} />
      ) : (
        <p className="pb-1 text-xs text-muted">{none}</p>
      )}
      {ruleSections.length > 0 && (
        <InfoButton title={t.gamePages.settlement.charges} small>
          <div className="flex flex-col gap-2 text-sm">
            {ruleSections.map(({ title, lines }) => (
              <section key={title}>
                <h4 className="font-medium">{title}</h4>
                {lines.map((line) => (
                  <p key={line} className="text-muted">
                    {line}
                  </p>
                ))}
              </section>
            ))}
            <p className="text-xs text-muted">{CHARGE_CLOCK_RULE}</p>
          </div>
        </InfoButton>
      )}
    </section>
  );
}
