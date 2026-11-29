import { cents, type PlayerGameView, type PlayerViewTransfer } from "@holdem-knight/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { BuyInRecord } from "@/components/game/BuyInRecord";
import { ColumnTitles, PersonCard, type ResultCard } from "@/components/game/ResultCards";
import { Page } from "@/components/Page";
import { copyLines, rowLines } from "@/components/players/copyLines";
import { OwnTag } from "@/components/players/OwnTag";
import { useMyAssignments } from "@/data/assignments";
import { ownSpaces, usePlayerGames } from "@/data/player-games";
import { useSession } from "@/data/session";
import { supabase } from "@/data/supabase";
import { t } from "@/i18n";
import { formatSeatTime, gameRuleLines } from "@/lib/charges";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { type CopyShown, copyShown, ratioText } from "@/lib/played-games";

export const Route = createFileRoute("/me_/games/$spaceId/$gameId")({
  component: PlayedGamePage,
});

const cardClass = "rounded-2xl border border-line bg-surface px-4 pt-1 pb-3";

const dayName = (day: string) => {
  const [, month = 1, date = 1] = day.split("-").map(Number);
  return t.me.income.day(month, date);
};

const CURRENCY_NAMES = { CNY: t.gamePages.list.panda, AUD: t.gamePages.list.kangaroo } as const;

/** The emblem at the right of the header, which leads back to 我的. */
function BackToMe() {
  return (
    <Link
      to="/me"
      aria-label={t.me.income.back}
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

/**
 * A game of another host's, as the account reads it from the copy of its record (ADR 0058): its
 * own card from the host's settlement page, open, then its transfers, what the game was played
 * under and how a chip difference was handled. Nothing on it can be changed, and nothing of any
 * other player shows but the other side of its own transfers.
 */
function PlayedGamePage() {
  const { spaceId, gameId } = Route.useParams();
  const shown = useShown(spaceId, gameId);

  if (shown.kind === "reading") {
    return (
      <Page
        title={
          // A title for a reader; the stand-in keeps the place of the day the page will show
          <>
            <span className="sr-only">{t.players.playerPage.gamesTitle}</span>
            <span className="invisible" aria-hidden>
              {dayName("2026-11-18")}
            </span>
          </>
        }
        actions={<BackToMe />}
      >
        <Placeholder />
      </Page>
    );
  }
  if (shown.kind !== "shown") {
    return (
      <Page title={t.players.playerPage.gamesTitle} actions={<BackToMe />}>
        <section className={cn(cardClass, "pt-3")}>
          <p className="text-sm text-muted">
            {shown.kind === "offline" ? t.me.played.needsConnection : t.me.played.notFound}
          </p>
          <Link to="/me" className="inline-flex min-h-11 items-center text-sm text-highlight">
            {t.me.income.back}
          </Link>
        </section>
      </Page>
    );
  }

  const { copy, host } = shown;
  return (
    <Page
      title={dayName(copy.day)}
      titleNote={
        <span className="flex min-w-0 items-center gap-2 self-center">
          {/* Short enough on a narrow phone that the emblem keeps its place beside the title */}
          <OwnTag className="max-w-28 sm:max-w-40">{host}</OwnTag>
          <span className="shrink-0 text-xs text-muted">{t.me.played.readOnly}</span>
        </span>
      }
      actions={<BackToMe />}
    >
      <PlayerCard copy={copy} />
      <TransfersCard copy={copy} />
      <SetupCard copy={copy} />
      {copy.difference !== 0 && <BalanceCard copy={copy} host={host} />}
    </Page>
  );
}

/** The cards' frames at their heights, unseen, while the copy is read. */
function Placeholder() {
  return (
    // Said to be reading, with nothing to see
    <div role="status" aria-busy="true">
      <span className="sr-only">{t.me.played.reading}</span>
      <div className="invisible" aria-hidden>
        <div className="flex flex-col gap-2">
          <div className="h-4" />
          <div className="h-40 rounded-xl border border-line" />
        </div>
        <section className={cn(cardClass, "mt-3")}>
          <div className="h-22" />
        </section>
        <section className={cn(cardClass, "mt-3")}>
          <div className="h-44" />
        </section>
      </div>
    </div>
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
    <div className="flex flex-col gap-2">
      <ColumnTitles first={t.common.player} />
      {/* The card cuts off what is drawn round it, so its row's focus ring is drawn inside the row;
          the record's 带入 line has room round it in the card and keeps its own */}
      <div className="[&>section>button:focus-visible]:-outline-offset-2">
        <PersonCard card={card} currency={currency} open={open} onToggle={() => setOpen(!open)} />
      </div>
    </div>
  );
}

/** A row of the cards under the first: a muted label at the left, the value at the right. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted">{label}</span>
      <span className="min-w-0 text-right tabular-nums">{children}</span>
    </li>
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

/** What the game was played under: points and ratio, blinds and Buy-in, time, the options on. */
function SetupCard({ copy }: { copy: PlayerGameView }) {
  const { terms, currency } = copy;
  // The rake is the host's, and stays out
  const rules = gameRuleLines(
    {
      ...(terms.insurance && { insurance: { ...terms.insurance } }),
      ...(terms.wage && { wage: terms.wage }),
      ...(terms.tableFee && { tableFee: terms.tableFee }),
    },
    (copy.charges ?? []).map((charge) => ({ ...charge, playerId: copy.playerId })),
    currency,
  );
  return (
    <section className={cn(cardClass, "mt-3")}>
      <CardTitle>{t.me.played.setup}</CardTitle>
      <ul className={rowsClass}>
        <Row label={t.me.played.pointsRatio}>
          <span className="inline-flex items-center gap-1">
            <CurrencyIcon currency={currency} className="size-4.5 text-muted" />
            {CURRENCY_NAMES[currency]}
            <span className="text-muted"> · </span>
            {ratioText(copy.chipRatio)}
          </span>
        </Row>
        <Row label={t.me.played.blindsBuyIn}>
          {`${copy.smallBlindChips} / ${copy.bigBlindChips}`}
          {copy.handChips !== undefined && (
            <>
              <span className="text-muted"> · </span>
              {copy.handChips.toLocaleString("zh-CN")}
            </>
          )}
        </Row>
        {copy.playedMs !== undefined && (
          <Row label={t.me.played.length}>{formatSeatTime(copy.playedMs)}</Row>
        )}
        {rules.length === 0 ? (
          <li className="flex min-h-11 items-center text-sm text-muted">{t.me.played.noOptions}</li>
        ) : (
          rules.map(({ label, rows }) => (
            <Row key={label} label={label}>
              {rows.map((items, row) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are fixed places
                <span key={row} className="flex flex-wrap justify-end gap-x-2">
                  {/* Each setting stays whole when the row wraps */}
                  {items.map((item) => (
                    <span key={item} className="whitespace-nowrap">
                      {item}
                    </span>
                  ))}
                </span>
              ))}
            </Row>
          ))
        )}
      </ul>
    </section>
  );
}

/** How the table's chip difference stood and was handled, worded as the settlement page words it. */
function BalanceCard({ copy, host }: { copy: PlayerGameView; host: string }) {
  const { difference, currency, result } = copy;
  const amount = formatGameMoney(cents(Math.abs(difference)), currency);
  const over = difference > 0;
  const handling =
    copy.imbalanceHandling === "split"
      ? `${t.game.imbalanceOptions.splitByShareOf(
          over ? t.game.imbalanceOptions.winnings : t.game.imbalanceOptions.losses,
        )} · ${t.me.played.myShare(formatGameMoney(result.share, currency, "exceptZero"))}`
      : copy.imbalanceHandling === "organizer"
        ? over
          ? t.me.played.hostCovers(host)
          : t.me.played.hostKeeps(host)
        : copy.imbalanceHandling === "ignore"
          ? t.game.imbalanceOptions.leaveAsIs
          : "—";
  return (
    <section className={cn(cardClass, "mt-3")}>
      <CardTitle>{t.me.played.balance}</CardTitle>
      <ul className={rowsClass}>
        <Row label={t.me.played.difference}>
          {over ? t.me.played.over(amount) : t.me.played.short(amount)}
        </Row>
        <Row label={t.me.played.handling}>{handling}</Row>
      </ul>
    </section>
  );
}
