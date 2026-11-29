import type { Charge, PlayerGameView, PlayerViewTransfer } from "@holdem-knight/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { BuyInRecord } from "@/components/game/BuyInRecord";
import { GameBlindsCash, GameOptionLine, GameTitle } from "@/components/game/GameOptions";
import { GameRulesPanel } from "@/components/game/GameRules";
import { BalanceTile, BuyInTile, GameHostLine, GameTiles, Tile } from "@/components/game/GameTiles";
import { formatElapsed } from "@/components/game/GameTimer";
import { ColumnTitles, PersonCard, type ResultCard } from "@/components/game/ResultCards";
import { handlingWords } from "@/components/game/SettlementSummary";
import { Page } from "@/components/Page";
import { copyLines, rowLines } from "@/components/players/copyLines";
import { useMyAssignments } from "@/data/assignments";
import { ownSpaces, usePlayerGames } from "@/data/player-games";
import { useSession } from "@/data/session";
import { supabase } from "@/data/supabase";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import type { GameOption } from "@/lib/game-history";
import { type CopyShown, copyShown } from "@/lib/played-games";

export const Route = createFileRoute("/me_/games/$spaceId/$gameId")({
  component: PlayedGamePage,
  // Opened from 牌局, the page leads back there instead of to 我的
  validateSearch: (search: Record<string, unknown>): { from?: "games" } =>
    search.from === "games" ? { from: "games" } : {},
});

/** Where the page leads back to, and what that is called: 牌局 when opened from it, else 我的. */
function useBack() {
  const { from } = Route.useSearch();
  return from === "games"
    ? ({ to: "/", label: t.game.transfers.backToTheMainView } as const)
    : ({ to: "/me", label: t.me.income.back } as const);
}

const cardClass = "rounded-2xl border border-line bg-surface px-4 pt-1 pb-3";

/** The options the option line lists: the rake is the host's, and stays out (ADR 0057). */
const PLAYER_OPTIONS: readonly GameOption[] = ["insurance", "wage", "tableFee"];

/** The emblem at the right of the header, which leads back to 我的, or to 牌局 when opened from it. */
function BackToMe() {
  const back = useBack();
  return (
    <Link
      to={back.to}
      aria-label={back.label}
      className="grid min-h-11 shrink-0 place-items-center"
    >
      <img src="/emblem-on-dark.svg" alt="" className="h-12 w-auto" />
    </Link>
  );
}

/**
 * Which of the account's copies the page is of, once it is known: only one of a space it holds a
 * confirmed record in and does not own. Any other space is gone, and nothing of it is read.
 */
function useShown(spaceId: string, gameId: string): CopyShown {
  const session = useSession();
  const assignments = useMyAssignments();
  const copies = usePlayerGames();
  return copyShown({
    session: supabase ? session.status : "unavailable",
    assignments: { data: assignments.data, loading: assignments.isLoading },
    copies: copies.data,
    ownSpaces: ownSpaces(session.status === "signed-in" ? session.userId : undefined),
    spaceId,
    gameId,
  });
}

/** What the settlement page's header and rules read of a game, from the copy. */
function gameOf(copy: PlayerGameView) {
  const { terms } = copy;
  return {
    id: copy.gameId,
    organizerId: copy.organizerId,
    createdAt: copy.startedAt,
    currency: copy.currency,
    chipRatio: copy.chipRatio,
    smallBlindChips: copy.smallBlindChips,
    bigBlindChips: copy.bigBlindChips,
    ...(copy.handChips !== undefined && { handChips: copy.handChips }),
    ...(copy.imbalanceHandling && { imbalanceHandling: copy.imbalanceHandling }),
    // Nothing of the rake, which is the host's
    ...(terms.insurance && { insurance: terms.insurance }),
    ...(terms.wage && { wage: terms.wage }),
    ...(terms.tableFee && { tableFee: terms.tableFee }),
  };
}

/**
 * A game of another host's, as the account reads it from the copy of its record (ADR 0058), in
 * the form of the host's settlement page: its header, the rules behind the settings icon, the host
 * line and the three boxes, then the player's own card, open, and their transfers. Nothing on it
 * can be changed, and nothing of any other player shows but the other side of its own transfers.
 */
function PlayedGamePage() {
  const { spaceId, gameId } = Route.useParams();
  const shown = useShown(spaceId, gameId);
  const back = useBack();
  // Closed on arrival, as on the settlement page
  const [rulesOpen, setRulesOpen] = useState(false);

  if (shown.kind === "reading") return <Placeholder />;
  if (shown.kind !== "shown") {
    return (
      <Page title={t.players.playerPage.gamesTitle} actions={<BackToMe />}>
        <section className={cn(cardClass, "pt-3")}>
          <p className="text-sm text-muted">
            {shown.kind === "offline" ? t.me.played.needsConnection : t.me.played.notFound}
          </p>
          <Link to={back.to} className="inline-flex min-h-11 items-center text-sm text-highlight">
            {back.label}
          </Link>
        </section>
      </Page>
    );
  }

  const { copy, host } = shown;
  const game = gameOf(copy);
  const charges: Charge[] = (copy.charges ?? []).map((charge) => ({
    ...charge,
    playerId: copy.playerId,
  }));
  return (
    <Page
      title={<GameTitle game={game} />}
      titleNote={<GameBlindsCash game={game} />}
      subtitle={
        <GameOptionLine
          game={game}
          shown={PLAYER_OPTIONS}
          settings={{ kind: "view", open: rulesOpen, onToggle: () => setRulesOpen(!rulesOpen) }}
        />
      }
      actions={<BackToMe />}
    >
      {rulesOpen && <GameRulesPanel game={game} charges={charges} none={t.me.played.noOptions} />}
      <TableFigures copy={copy} host={host} />
      <PlayerCard copy={copy} />
      <TransfersCard copy={copy} />
    </Page>
  );
}

/**
 * The host line and the three boxes of the settlement page, from the copy: the host and the start,
 * how a chip difference was handled as plain words, then the table's Buy-in, the length and the
 * chip balance, the first and last switching between cash and chips on a tap as there. A copy
 * written before it held the table's figures has 「—」 for them.
 */
function TableFigures({ copy, host }: { copy: PlayerGameView; host: string }) {
  const game = gameOf(copy);
  const { tableBoughtChips, differenceChips } = copy;
  // The chips' difference where the copy has it, else the cash one, whose sign is the same
  const difference = differenceChips ?? copy.difference;
  return (
    <section aria-label={t.game.settlementSummary.gameInfo}>
      <GameHostLine
        game={game}
        host={host}
        end={
          difference !== 0 && (
            <span className="max-w-[45%] min-w-0 shrink-0 truncate pb-px text-xs leading-none text-muted">
              {handlingWords(game, difference, host)}
            </span>
          )
        }
      />
      <GameTiles>
        {tableBoughtChips === undefined ? (
          <Tile label={t.game.gameTiles.totalBuyIn("")}>—</Tile>
        ) : (
          <BuyInTile game={game} boughtChips={tableBoughtChips} />
        )}
        <Tile label={t.game.settlementSummary.length}>
          {copy.playedMs === undefined ? "—" : formatElapsed(copy.playedMs)}
        </Tile>
        {differenceChips === undefined ? (
          <Tile label={t.game.gameTiles.chipBalance}>—</Tile>
        ) : (
          <BalanceTile game={game} balanceChips={differenceChips} />
        )}
      </GameTiles>
    </section>
  );
}

/**
 * The page's parts at their heights, unseen, while the copy is read: the header's three lines,
 * the host line and the boxes, the column titles and the frame of the card, so nothing above the
 * card moves when it arrives.
 */
function Placeholder() {
  return (
    <Page
      title={
        // A title for a reader; the stand-in keeps the place of the blinds the page will show
        <>
          <span className="sr-only">{t.players.playerPage.gamesTitle}</span>
          <span className="invisible" aria-hidden>
            0 / 0
          </span>
        </>
      }
      subtitle={<p className="min-h-5" aria-hidden />}
      actions={<BackToMe />}
    >
      {/* Said to be reading, with nothing to see */}
      <div role="status" aria-busy="true">
        <span className="sr-only">{t.me.played.reading}</span>
        <div className="invisible" aria-hidden>
          <GameHostLine game={{ organizerId: "", createdAt: 0 }} host="—" />
          <GameTiles>
            <Tile label={t.game.gameTiles.totalBuyIn("")}>—</Tile>
            <Tile label={t.game.settlementSummary.length}>—</Tile>
            <Tile label={t.game.gameTiles.chipBalance}>—</Tile>
          </GameTiles>
          <div className="mt-3 flex flex-col gap-2">
            <ColumnTitles first={t.common.player} />
            <div className="h-40 rounded-xl border border-line" />
          </div>
          <section className={cn(cardClass, "mt-3")}>
            <div className="h-22" />
          </section>
        </div>
      </div>
    </Page>
  );
}

/** The player's own card from the host's settlement page, open on arrival. */
function PlayerCard({ copy }: { copy: PlayerGameView }) {
  const [open, setOpen] = useState(true);
  const { result, record, handChips, currency } = copy;
  // A copy with its lines has both its record and its charges, and is not marked; anything else
  // shows the row's figures alone
  const whole = copy.linesLeftOut !== true && record !== undefined && copy.charges !== undefined;
  const game = {
    ...(handChips !== undefined && { handChips }),
    chipRatio: copy.chipRatio,
    currency,
  };
  const card: ResultCard = {
    id: copy.playerId,
    name: copy.name ?? t.common.unknownPlayer,
    // As the settlement page counts them; with its lines, the record's Buy-ins held are the same
    hands: handChips === undefined ? "—" : String(result.boughtChips / handChips),
    chips: result.cashedOutChips.toLocaleString("zh-CN"),
    netChips: result.cashedOutChips - result.boughtChips,
    base: result.chipNet,
    // A card has a body to unfold only with a record or lines; without its record, an empty one
    // keeps 合计 there however few figures the row has
    record: whole ? <BuyInRecord game={game} entries={record} /> : null,
    lines: whole ? copyLines(copy) : rowLines(copy),
    total: result.total,
    collapsible: true,
  };
  return (
    // As far under the boxes as the settlement page's cards are
    <div className="mt-3 flex flex-col gap-2">
      <ColumnTitles first={t.common.player} />
      {/* The card cuts off what is drawn round it, so its row's focus ring is drawn inside the row;
          the record's 带入 line has room round it in the card and keeps its own */}
      <div className="[&>section>button:focus-visible]:-outline-offset-2">
        <PersonCard card={card} currency={currency} open={open} onToggle={() => setOpen(!open)} />
      </div>
    </div>
  );
}

function CardTitle({ children }: { children: ReactNode }) {
  return <h2 className="flex min-h-11 items-center text-sm text-muted">{children}</h2>;
}

const rowsClass = "divide-y divide-line";

/** Who is on the other side of a transfer, as the copy names them. */
const nameOf = (transfer: PlayerViewTransfer) =>
  transfer.with === "insurance"
    ? t.common.insurance
    : (transfer.withName ?? t.common.unknownPlayer);

function TransferState({ transfer }: { transfer: PlayerViewTransfer }) {
  if (transfer.done) {
    const at = transfer.doneAt === undefined ? undefined : new Date(transfer.doneAt);
    // A time that is not one is left out, as one never kept is
    const valid = at !== undefined && Number.isFinite(at.getTime());
    return (
      <span className="text-muted">
        {valid
          ? t.me.played.madeOn(
              t.me.transfers.made,
              t.me.income.day(at.getMonth() + 1, at.getDate()),
            )
          : t.me.transfers.made}
      </span>
    );
  }
  if (transfer.bad) return <span className="text-loss">{t.common.badDebt}</span>;
  return <span className="text-highlight">{t.me.transfers.open}</span>;
}

/** The transfers the player is part of, as stored, with how each stands: nothing to tick. */
function TransfersCard({ copy }: { copy: PlayerGameView }) {
  return (
    <section className={cn(cardClass, "mt-3")}>
      <CardTitle>{t.me.played.transfers}</CardTitle>
      {copy.transfers.length === 0 ? (
        <p className="flex min-h-11 items-center text-sm text-muted">{t.me.played.noTransfers}</p>
      ) : (
        <ul className={rowsClass}>
          {copy.transfers.map((transfer, index) => {
            const name = nameOf(transfer);
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: the copy keeps them in its order
                key={index}
                className="flex min-h-11 items-center justify-between gap-3 py-1.5 text-sm"
              >
                {/* A long name wraps; the amount and how it stands stay whole at the right */}
                <span className="min-w-0 text-muted [overflow-wrap:anywhere]">
                  {transfer.direction === "pay"
                    ? t.me.played.payTo(name)
                    : t.me.played.paysMe(name)}
                </span>
                <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
                  {formatGameMoney(transfer.amount, copy.currency)}
                  <span className="text-muted"> · </span>
                  <TransferState transfer={transfer} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
