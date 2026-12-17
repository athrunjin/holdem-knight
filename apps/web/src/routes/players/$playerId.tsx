import {
  type Cents,
  type Currency,
  type Game,
  type GameSummary,
  type Player,
  type PlayerPayments,
  playerNumberText,
  playerPayments,
  transferReport,
} from "@holdem-knight/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { HistorySection } from "@/components/game/HistorySection";
import { InfoButton } from "@/components/InfoButton";
import { Page } from "@/components/Page";
import { AssignDialog } from "@/components/players/AssignDialog";
import { OwnTag } from "@/components/players/OwnTag";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { PlayerResults } from "@/components/players/PlayerResults";
import {
  AssignEntry,
  hasAssignEntry,
  useRecordAccount,
  WaitingRow,
} from "@/components/players/RecordAccount";
import { PartyRow, TransferBack, useTransferDraft } from "@/components/transfers/TransferRows";
import { useGames } from "@/data/games";
import { isOwnRecord, usePlayers } from "@/data/players";
import { useGameSummaries } from "@/data/summaries";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { dayOf } from "@/lib/game-day";
import { DEFAULT_HISTORY_STATE } from "@/lib/game-history";
import { useListReturn } from "@/lib/list-return";
import { QuietMotion, useQuietArrival } from "@/lib/motion";

export const Route = createFileRoute("/players/$playerId")({
  component: PlayerPage,
});

const cardClass = "rounded-2xl border border-line bg-surface";

/**
 * A 44px target over a 16px-high control on the name's line: it reaches 28px up into the header's
 * top margin, where nothing else is, and ends at the bottom of the control, where the target of
 * the line under the name begins.
 */
const TARGET_UP = "relative before:absolute before:inset-x-0 before:-top-7 before:bottom-0";

/** The games of this page are folded until they are asked for. */
const GAMES_FOLDED = { ...DEFAULT_HISTORY_STATE, open: false };

function PlayerPage() {
  const { playerId } = Route.useParams();
  const { data: players, isPending } = usePlayers();
  const { data: summaries } = useGameSummaries();
  const { data: games } = useGames();

  if (isPending) return null;
  const player = players?.find(({ id }) => id === playerId);
  if (!player) {
    return (
      <Page title={t.players.title}>
        <p className="text-muted">{t.players.playerPage.thisPlayerCantBeFound}</p>
        <Link to="/players" className="mt-2 inline-flex min-h-11 items-center text-highlight">
          {t.players.playerPage.backToPlayers}
        </Link>
      </Page>
    );
  }

  return <PlayerPageFound player={player} summaries={summaries} games={games} />;
}

function PlayerPageFound({
  player,
  summaries,
  games,
}: {
  player: Player;
  summaries: readonly GameSummary[] | undefined;
  games: readonly Game[] | undefined;
}) {
  const playerId = player.id;
  // How the record stands to an account, where that is known (ADR 0056)
  const account = useRecordAccount(player);
  // Only a record with no account has a line under its name: assigned, the header is any page's;
  // waiting, its row is at the top of the page
  const line = hasAssignEntry(account);
  const [assigning, setAssigning] = useState(false);

  return (
    <Page
      title={player.name}
      // As today: where the name does not fit beside the emblem, the emblem goes under the header
      headingFirst
      heading={
        // The avatar centred beside the name's line and the line under it, which starts where the name
        // does and reads with it as a title and its subtitle. Without the line, the name sits where it
        // does on every page's header (4px over its centre, as the title's line puts it); the line
        // only adds itself under the name, which does not move
        <div className="flex min-w-0 items-center gap-3">
          <PlayerAvatar id={player.id} name={player.name} size="lg" />
          <div className={cn("min-w-0 flex-1 pt-1", line ? "pb-1" : "pb-3")}>
            {/* The number, the pencil and the (i) stay on the name's line; the name gives way */}
            <div className="flex items-baseline gap-x-2">
              <p
                aria-hidden
                className="min-w-0 truncate text-2xl font-semibold tracking-tight md:text-3xl"
              >
                {player.name}
              </p>
              <span className="flex shrink-0 items-center gap-1 text-sm font-normal text-muted tabular-nums">
                {isOwnRecord(player) && <OwnTag className="mr-1" />}
                {player.number !== undefined && playerNumberText(player.number)}
                {/* Its 44px target reaches up into the header's top margin and stops where the line
                    under the name starts, so neither the line nor its target moves the name */}
                <Link
                  to="/players/$playerId/edit"
                  params={{ playerId }}
                  aria-label={t.players.playerPage.editPlayer}
                  className={cn("grid h-4 w-11 place-items-center text-highlight", TARGET_UP)}
                >
                  <Pencil className="size-4" strokeWidth={1.75} aria-hidden />
                </Link>
                <InfoButton
                  title={t.players.playerPage.result}
                  small
                  // Widened into the room after it, as the pencil is right before it
                  className={cn("h-4 w-6 after:hidden", TARGET_UP, "before:-right-5")}
                >
                  <p className="text-sm text-muted">{t.players.playerPage.explain}</p>
                </InfoButton>
              </span>
            </div>
            {line && <AssignEntry onAssign={() => setAssigning(true)} />}
          </div>
        </div>
      }
      actions={
        <Link
          to="/players"
          aria-label={t.players.playerPage.back}
          className="grid min-h-11 shrink-0 place-items-center"
        >
          {/* The emblem, as on the settlement page */}
          <img src="/emblem-on-dark.svg" alt="" className="h-12 w-auto" />
        </Link>
      }
    >
      {account?.status === "pending" && <WaitingRow assignment={account.assignment} />}
      {summaries === undefined ? (
        // While the games are read, the total's place stays empty for a moment
        <section className={cn(cardClass, "min-h-36")} />
      ) : (
        <History player={player} summaries={summaries} games={games ?? []} />
      )}
      {assigning && (
        <AssignDialog
          player={player}
          games={
            (summaries ?? []).filter((s) => s.players.some((p) => p.playerId === player.id)).length
          }
          onClose={() => setAssigning(false)}
        />
      )}
    </Page>
  );
}

function History({
  player,
  summaries,
  games,
}: {
  player: Player;
  summaries: readonly GameSummary[];
  games: readonly Game[];
}) {
  const today = dayOf(Date.now());
  // Come back to from a game, the page is where it was left and nothing plays in again
  const returning = useListReturn(`/players/${player.id}`);
  const quiet = useQuietArrival(returning);
  const played = summaries.filter((s) => s.players.some((p) => p.playerId === player.id));

  return (
    <QuietMotion value={quiet}>
      <div className="pb-8">
        <PlayerResults
          playerId={player.id}
          summaries={summaries}
          viewKey="player.view.3"
          curveKey={player.id}
        >
          {(filter) => (
            <>
              {/* The host's own record is the organizer: what they pay or are paid is on 转账 (ADR 0051) */}
              {!isOwnRecord(player) && (
                <Payments
                  player={player}
                  payments={playerPayments(summaries, player.id, filter.currency)}
                  summaries={summaries}
                  currency={filter.currency}
                  today={today}
                />
              )}

              {/* Folded until asked for; narrowed by the bar at the top, then by its own, and ordered as on the games page */}
              <div className="mt-5">
                <HistorySection
                  games={games.filter(({ id }) => played.some((s) => s.id === id))}
                  title={t.players.playerPage.gamesTitle}
                  storageKey="player.history"
                  initial={GAMES_FOLDED}
                  playerId={player.id}
                  narrowedTo={filter}
                />
              </div>
            </>
          )}
        </PlayerResults>
      </div>
    </QuietMotion>
  );
}

/**
 * How the player stands with the organizer now, whatever the games shown above: the transfers
 * still to make and the bad debts, each ticked and confirmed here as on 转账, and how promptly they
 * have paid. With more than one transfer the lines are folded under their total.
 */
function Payments({
  player,
  payments,
  summaries,
  currency,
  today,
}: {
  player: Player;
  payments: PlayerPayments;
  summaries: readonly GameSummary[];
  currency: Currency;
  today: string;
}) {
  const { draft, disabled } = useTransferDraft();
  const { timed, late, averageDays } = payments;
  const withPlayer = (state: "open" | "bad") =>
    transferReport(summaries, { currency, state }).parties.find(
      ({ partyId }) => partyId === player.id,
    );
  const open = withPlayer("open");
  const bad = withPlayer("bad");
  const money = (value: Cents) => formatGameMoney(value, currency);
  const playKey = `${player.id}${currency}`;

  return (
    <section className="mt-5">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="font-medium">{t.players.playerPage.payments}</h2>
        {/* Only where the time of a tick was kept is there anything to say */}
        {timed > 0 && (
          <p className="text-xs text-muted tabular-nums">
            <span className={cn(late > 0 && "text-loss")}>
              {late > 0 ? t.players.playerPage.late(late) : t.players.playerPage.neverLate}
            </span>
            {averageDays !== undefined && ` · ${t.players.playerPage.averageDays(averageDays)}`}
          </p>
        )}
      </div>
      {!open && !bad ? (
        <p className="px-1 py-2 text-sm text-muted">{t.players.playerPage.nothingBetween}</p>
      ) : (
        // A line's icon leads to its game and back to this page
        <TransferBack value={{ from: "player", player: player.id }}>
          <ul>
            {open && (
              <PartyRow
                party={open}
                name={t.me.transfers.open}
                isPlayer={false}
                state="open"
                today={today}
                index={0}
                playKey={playKey}
                money={money}
                draft={draft}
                disabled={disabled}
              />
            )}
            {bad && (
              <PartyRow
                party={bad}
                name={t.common.badDebt}
                isPlayer={false}
                state="bad"
                today={today}
                index={1}
                playKey={playKey}
                money={money}
                draft={draft}
                disabled={disabled}
              />
            )}
          </ul>
        </TransferBack>
      )}
    </section>
  );
}
