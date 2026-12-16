import {
  type GameSettings,
  handUnderWay,
  insuranceActive,
  rakeChips,
  toGameSettingsForm,
  updateGameSettings,
} from "@holdem-knight/core";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { DeleteGameFoot } from "@/components/game/DeleteGameStep";
import { GameSettingsForm } from "@/components/game/GameSettingsForm";
import { LockedGameLine, useGameLocked } from "@/components/layout/SetAsideNotice";
import { Page } from "@/components/Page";
import { useGame, useHasLedgerEvents, useSaveGameSettings } from "@/data/games";
import { useInsuranceHands } from "@/data/insurance";
import { useLedger } from "@/data/ledger";
import { t } from "@/i18n";

export const Route = createFileRoute("/games/$gameId/settings")({
  component: GameSettingsPage,
});

function GameSettingsPage() {
  const { gameId } = Route.useParams();
  const navigate = Route.useNavigate();
  const { data: game } = useGame(gameId);
  const { data: hasLedgerEvents } = useHasLedgerEvents(gameId);
  const { data: events } = useLedger(gameId);
  const { data: hands } = useInsuranceHands(gameId);
  const saveGame = useSaveGameSettings();
  const locked = useGameLocked(gameId);

  if (!game || hasLedgerEvents === undefined || !events || !hands || locked === undefined) {
    return null;
  }
  // A game holding records from a newer version has the line in place of its settings (ADR 0061)
  if (locked) {
    return (
      <Page title={t.gamePages.settings.editSettings}>
        <LockedGameLine />
      </Page>
    );
  }
  // A settled game's settings do not change: its results are opened again first. Its table shows no
  // way here, so this is an old link or a step back
  if (game.status === "settled") {
    return <Navigate to="/games/$gameId" params={{ gameId }} replace />;
  }
  // A hand under way counts too: with insurance off it could be neither finished nor dropped
  const insuranceUsed =
    insuranceActive(events) || (hands ?? []).some((hand) => hand.status === "open");
  const rakeUsed = rakeChips(events) > 0;

  function handleSubmit(settings: GameSettings) {
    if (!game || hasLedgerEvents === undefined) return;
    if (!events) return;
    const locks = { hasLedgerEvents, insuranceUsed, rakeUsed };
    saveGame.mutate(updateGameSettings(game, settings, locks), {
      onSuccess: () => navigate({ to: "/games/$gameId", params: { gameId }, replace: true }),
    });
  }

  return (
    <Page title={t.gamePages.settings.editSettings}>
      <GameSettingsForm
        initial={toGameSettingsForm(game)}
        submitLabel={t.common.save}
        basicsLocked={hasLedgerEvents}
        showBuyIn={!hasLedgerEvents || game.handChips !== undefined}
        showInsurance={game.handChips !== undefined}
        initialInsurance={game.insurance}
        lastInsurance={game.insurance}
        lastInsuranceLabel={t.gamePages.settings.thisGamesInsuranceSettings}
        insuranceLocked={insuranceUsed}
        insuranceFrozen={hands.some((hand) => hand.status === "open" && handUnderWay(hand))}
        initialTableFee={game.tableFee}
        lastTableFee={game.tableFee}
        lastTableFeeLabel={t.gamePages.settings.thisGamesTimeChargeSettings}
        initialWage={game.wage}
        lastWage={game.wage}
        lastWageLabel={t.gamePages.settings.thisGamesDealerWageSettings}
        initialRake={game.rake}
        lastRake={game.rake}
        lastRakeLabel={t.gamePages.settings.thisGamesRakeSettings}
        lastBasics={game}
        lastBasicsLabel={t.gamePages.settings.thisGamesBasics}
        lastSources={game.sources}
        rakeLocked={rakeUsed}
        saving={saveGame.isPending}
        saveFailed={saveGame.isError}
        onSubmit={handleSubmit}
      />
      {/* The way to delete a game without a swipe; deleted, the page is left for 牌局 */}
      <DeleteGameFoot game={game} onDeleted={() => navigate({ to: "/", replace: true })} />
    </Page>
  );
}
