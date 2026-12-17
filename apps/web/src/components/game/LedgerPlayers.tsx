import {
  type Cents,
  type Charge,
  type ChargeWaiver,
  cents,
  chipsToCents,
  type Game,
  INSURANCE_PLAYER_ID,
  type LedgerEvent,
  ORGANIZER_PLAYER_ID,
  type PlayerLedger,
  RAKE_PLAYER_ID,
} from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Pause, Play, UserPen } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Modal } from "@/components/insurance/Modal";
import { MiniSwitch } from "@/components/MiniSwitch";
import { t } from "@/i18n";
import { ACTION_FITS, nextActionFit } from "@/lib/action-fit";
import { type CardSort, DEFAULT_SORT, nextSort } from "@/lib/card-sort";
import { breakable, formatSignedChips, netColor } from "@/lib/chips";
import { cn } from "@/lib/cn";
import { formatGameAmount, formatGameMoney } from "@/lib/currency";
import { readerLabel } from "@/lib/reader-label";
import { BuyInRecord } from "./BuyInRecord";
import { chargeLines, organizerIncomeLines } from "./chargeLines";
import type { LiveCharges } from "./liveCharges";
import {
  ColumnTitles,
  columnsClass,
  figureClass,
  headingTargetClass,
  InsuranceName,
  insuranceNameClass,
  PersonCard,
  RakeCells,
  RakeName,
  type ResultCard,
  rakeNameClass,
  sortResultCards,
} from "./ResultCards";
import { StackField } from "./StackField";

const actionClass = "min-h-11 shrink-0 rounded-lg border border-line px-2 text-sm font-medium";
const listClass = "divide-y divide-line rounded-xl border border-line bg-surface px-2";
const rowClass = "flex min-h-13 items-center gap-1.5 py-1";
/** How long 结算并下桌 stays lit, waiting for the tap that confirms it. */
const ARMED_MS = 5000;
/** A second tap this soon after the first is the same tap twice, not a confirmation. */
const DOUBLE_TAP_MS = 350;

/** Tappable figures keep a 44px target, wider than the Buy-in column they sit in. */
const cellButtonClass = "min-h-11 tabular-nums";

interface LedgerPlayersProps {
  game: Game;
  events: readonly LedgerEvent[];
  /** Named as on the settlement page */
  organizerName: string;
  players: readonly PlayerLedger[];
  nameOf: (playerId: string) => string;
  /** The suffix that tells a namesake apart, kept in view when the name is cut short */
  nameSuffixOf: (playerId: string) => string | undefined;
  /** Initials for ordering by name */
  initialsOf: (playerId: string, name: string) => string;
  /** Actions are hidden once the game is settled */
  editable: boolean;
  /** Everyone's time and charges so far, as of the moment the cards show */
  live: LiveCharges;
  /** Lets a player off a charge, or charges it again, as on the settlement page */
  onWaive: (key: ChargeWaiver, waived: boolean) => void;
  /** While a waiver is being saved */
  waiving: boolean;
  onEditHands: (playerId: string) => void;
  /** A stack typed over on the card */
  onSetStack: (playerId: string, chips: number) => void;
  onRebuy: (playerId: string) => void;
  /** A first buy-in for the organizer, or for an insurance seat the game is missing */
  onJoin: (playerId: string) => void;
  onReturn: (playerId: string) => void;
  /** Everyone who left comes back */
  onReturnAll: () => void;
  /** The player leaves with the chips on the page, at once */
  onLeave: (playerId: string) => void;
  /** Whether a seated player's time is paused */
  isPaused: (playerId: string) => boolean;
  /** Pauses a player's time, or resumes it: what the card showed when it was tapped */
  onPause: (playerId: string, pause: boolean) => void;
  /** The player whose pause or resume is being saved */
  pausingId: string | undefined;
  /** Opens the rake: what has been taken so far, and adding to it */
  onRake: () => void;
  /**
   * Adding a player: a row to invite the first one while no one is seated, then a small plus at
   * the foot of the seated players. Missing once the game is settled.
   */
  addPlayer?: ((variant: "invite" | "plus") => ReactNode) | undefined;
  /** Whether the seated players' cards are open, on their record, charges and total */
  detailMode: boolean;
  onDetailModeChange: (on: boolean) => void;
}

/** The outline of a small button on a 合计 line. The tap target around it is 44px tall. */
const pillClass = "rounded-lg border px-2 py-1 text-xs font-medium";

/**
 * 结算并下桌, which takes two taps. The first lights it: it lifts and grows a little, reads 确认结算
 * and fills with green that runs out from the right while it stays lit. The fill is a second copy
 * of the label, dark on green, cut back from the right, so the text changes color where the green
 * ends. The label and 确认结算 both hold the width, so lighting the button moves nothing beside it.
 * Where the line is short it reads its short label (Cash out).
 */
function SettleButton({
  armed,
  short = false,
  onClick,
}: {
  armed: boolean;
  /** Only on a seated player's line, beside the pause button */
  short?: boolean;
  onClick: () => void;
}) {
  const words = t.game.ledgerPlayers;
  const label = short ? words.cashOutShort : words.cashOutLeave;
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 shrink-0 items-center">
      <span
        className={cn(
          pillClass,
          "relative grid transition-transform duration-200 motion-reduce:transition-none",
          armed ? "-translate-y-0.5 scale-110 border-accent text-win" : "border-line",
        )}
      >
        <span className="invisible col-start-1 row-start-1" aria-hidden>
          {label}
        </span>
        <span className="invisible col-start-1 row-start-1" aria-hidden>
          {words.confirm}
        </span>
        <span className="col-start-1 row-start-1 text-center">{armed ? words.confirm : label}</span>
        {armed && (
          <span
            aria-hidden
            style={{ animationDuration: `${ARMED_MS}ms` }}
            className="absolute -inset-px grid animate-drain place-items-center rounded-[inherit] bg-accent text-accent-text"
          >
            {words.confirm}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * 暂停计时, or 继续计时 in gold while the player's time is paused. It acts at once, with no
 * confirmation. While its write is being saved it keeps focus but takes no tap.
 */
function PauseButton({
  paused,
  pending,
  short,
  onClick,
}: {
  paused: boolean;
  pending: boolean;
  short: boolean;
  onClick: () => void;
}) {
  const Icon = paused ? Play : Pause;
  const words = t.game.ledgerPlayers;
  const full = paused ? words.resumeTime : words.pauseTime;
  const shortWord = paused ? words.resumeShort : words.pauseShort;
  return (
    <button
      type="button"
      aria-disabled={pending || undefined}
      onClick={() => {
        if (!pending) onClick();
      }}
      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center"
    >
      <span
        className={cn(
          pillClass,
          "flex items-center gap-1 whitespace-nowrap",
          paused ? "border-highlight text-highlight" : "border-line",
          pending && "opacity-60",
        )}
      >
        <Icon className="size-3 shrink-0" aria-hidden />
        {short ? shortWord : full}
      </span>
    </button>
  );
}

/**
 * The buttons on a seated player's 合计 line: 暂停计时 left of 结算并下桌, apart by more than the lit
 * button grows on each side, and clear of the amount by as much. Where the line cannot hold 合计,
 * both buttons and the amount, measured as laid out in the language in use, the pause button's
 * word shortens to 暂停 or 继续 before anything wraps, then the settle button's label to its short
 * one (`nextActionFit`). Both always keep a word. It takes the longer words back once the line is
 * wide enough for them.
 */
function PlayerActions({
  paused,
  pending,
  onPause,
  settle,
}: {
  paused: boolean;
  pending: boolean;
  onPause: () => void;
  /** The settle button, with its short label or not */
  settle: (short: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(0);
  // The width each longer word took when it did not fit
  const needed = useRef<number[]>([]);
  // The words the widths were measured with: pausing or resuming changes them
  const measuredPaused = useRef(paused);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new word is measured again
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (measuredPaused.current !== paused) {
      // Widths taken with the other words say nothing about these: start again from the whole words
      measuredPaused.current = paused;
      needed.current = [];
      if (fit !== 0) {
        setFit(0);
        return;
      }
    }
    const check = () => {
      const style = getComputedStyle(box);
      const room =
        box.clientWidth -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0);
      const children = [...box.children] as HTMLElement[];
      const gap = Number.parseFloat(style.columnGap) || 0;
      const width =
        children.reduce((total, child) => total + child.offsetWidth, 0) +
        gap * Math.max(0, children.length - 1);
      const next = nextActionFit(fit, width, room, needed.current);
      needed.current = next.needed;
      if (next.fit !== fit) setFit(next.fit);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, [fit, paused]);
  const step = ACTION_FITS[fit] ?? "full";
  return (
    <span ref={ref} className="flex min-w-0 flex-1 items-center justify-end gap-2 pr-1.5">
      <PauseButton paused={paused} pending={pending} short={step !== "full"} onClick={onPause} />
      {settle(step === "shortBoth")}
    </span>
  );
}

export function LedgerPlayers({
  game,
  events,
  organizerName,
  players,
  nameOf,
  nameSuffixOf,
  initialsOf,
  editable,
  live,
  onWaive,
  waiving,
  onEditHands,
  onSetStack,
  onRebuy,
  onJoin,
  onReturn,
  onReturnAll,
  onLeave,
  isPaused,
  onPause,
  pausingId,
  onRake,
  addPlayer,
  detailMode,
  onDetailModeChange,
}: LedgerPlayersProps) {
  const { id: gameId, handChips, chipRatio: ratio, currency } = game;
  // The organizer's card starts open when there are wages or table fees to watch
  const [organizerOpen, setOrganizerOpen] = useState(
    game.tableFee !== undefined || game.wage !== undefined,
  );
  const [leftOpen, setLeftOpen] = useState(false);
  const [sort, setSort] = useState<CardSort>(DEFAULT_SORT);
  const [managing, setManaging] = useState(false);
  // Whether folded cards show what the players owe and their result after it. Games that charge
  // players outside their chips have the switch, on to begin with and apart from 详细模式
  const hasFees = game.tableFee !== undefined || game.wage !== undefined;
  const [withFees, setWithFees] = useState(true);
  // Cards opened or closed one by one, against the 详细模式 switch
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // The player whose 结算并下桌 is lit, waiting for the tap that confirms it
  const [armedId, setArmedId] = useState<string>();
  const armedAt = useRef(0);
  const armTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(armTimer.current), []);

  /**
   * Settling reads the Buy-ins and chips on the page, so it always takes two taps. The first
   * lights the button for a few seconds and blinks the figures to check. A tap while it is lit
   * settles the player at once, and once it goes out the next tap only lights it again.
   */
  function settle(playerId: string) {
    const now = Date.now();
    if (playerId === armedId) {
      if (now - armedAt.current < DOUBLE_TAP_MS) return;
      window.clearTimeout(armTimer.current);
      setArmedId(undefined);
      onLeave(playerId);
      return;
    }
    armedAt.current = now;
    setArmedId(playerId);
    window.clearTimeout(armTimer.current);
    armTimer.current = window.setTimeout(() => setArmedId(undefined), ARMED_MS);
  }

  /** The Buy-ins and chips to check, while their player's button is lit. */
  const flash = (playerId: string) =>
    playerId === armedId && "animate-flash rounded-md text-highlight";

  const seat = players.find((p) => p.playerId === INSURANCE_PLAYER_ID);
  // An organizer who plays stays in the organizer's card, never among the players
  const host = players.find((p) => p.playerId === ORGANIZER_PLAYER_ID);
  const rakeSeat = players.find((p) => p.playerId === RAKE_PLAYER_ID);
  const people = players.filter(
    (p) =>
      p.playerId !== INSURANCE_PLAYER_ID &&
      p.playerId !== ORGANIZER_PLAYER_ID &&
      p.playerId !== RAKE_PLAYER_ID,
  );
  const seated = people.filter((p) => p.seated);
  const left = people.filter((p) => !p.seated);
  const money = (chips: number) => formatGameMoney(chipsToCents(chips, ratio), currency);
  const amount = (value: Cents) =>
    formatGameAmount(value, currency, value === 0 ? "auto" : "exceptZero");

  /** What is still charged, waived charges left out. */
  const owed = (match: (charge: Charge) => boolean) =>
    cents(
      live.charges
        .filter((charge) => !charge.waived && match(charge))
        .reduce((total, charge) => total + charge.amount, 0),
    );
  const tableFees = owed((c) => c.kind === "table_fee");
  const wages = owed((c) => c.kind === "wage");
  const charged = { tableFee: game.tableFee !== undefined, wage: game.wage !== undefined };
  const insurance = seat && chipsToCents(seat.netChips, ratio);
  const ownCash = host && chipsToCents(host.netChips, ratio);
  const rakeTaken = rakeSeat?.netChips ?? 0;
  const rake = chipsToCents(rakeTaken, ratio);
  const organizerTotal = cents((ownCash ?? 0) + (insurance ?? 0) + rake + tableFees + wages);
  // A game with insurance or rake always shows its seat, and so does one turned off with records
  const showInsurance = seat !== undefined || game.insurance !== undefined;
  const showRake = rakeSeat !== undefined || game.rake !== undefined;
  const showOrganizer =
    editable || host !== undefined || showInsurance || showRake || charged.tableFee || charged.wage;
  const dash = (align: string) => <span className={cn(align, "text-muted")}>—</span>;

  /**
   * A first buy-in, for the organizer or a missing insurance seat. The organizer's is a plain dash
   * that still takes the tap: most organizers never play, so it does not ask to be pressed.
   */
  function join(playerId: string, label: string) {
    if (!editable) return dash("text-center");
    const quiet = playerId === ORGANIZER_PLAYER_ID;
    return (
      <button
        type="button"
        aria-label={label}
        onClick={() => onJoin(playerId)}
        className={cn(cellButtonClass, "-mx-0.5", quiet ? "text-muted" : "text-highlight")}
      >
        {quiet ? "—" : "+"}
      </button>
    );
  }

  function hands(player: PlayerLedger) {
    const { playerId, boughtChips, seated: atTable } = player;
    if (handChips === undefined) {
      return editable && atTable ? (
        <button
          type="button"
          onClick={() => onRebuy(playerId)}
          className={cn(cellButtonClass, "-mx-0.5 text-xs text-highlight")}
        >
          {t.common.rebuy}
        </button>
      ) : (
        dash("text-center")
      );
    }
    const count = boughtChips / handChips;
    if (!editable || !atTable) return <span className="text-center">{count}</span>;
    return (
      <button
        type="button"
        aria-label={t.game.ledgerPlayers.enterSBuyInsNow(nameOf(playerId), count)}
        onClick={() => onEditHands(playerId)}
        className={cn(cellButtonClass, "-mx-0.5", flash(playerId))}
      >
        {count}
      </button>
    );
  }

  /** The stack at the table, or what a player who left cashed out. */
  function stack({ playerId, stackChips, cashedOutChips, seated: atTable }: PlayerLedger) {
    if (!editable || !atTable) {
      const chips = atTable ? stackChips : cashedOutChips;
      return (
        <span className={cn(figureClass, "text-center")}>
          {breakable(chips.toLocaleString("zh-CN"))}
        </span>
      );
    }
    return (
      <StackField
        chips={stackChips}
        label={t.game.ledgerPlayers.sChips(nameOf(playerId))}
        className={flash(playerId)}
        onCommit={(chips) => onSetStack(playerId, chips)}
      />
    );
  }

  /** The win or loss in chips. */
  function net(netChips: number) {
    return (
      <span className={cn(figureClass, "text-right", netColor(netChips))}>
        {breakable(formatSignedChips(netChips))}
      </span>
    );
  }

  const isOpen = (playerId: string) => detailMode !== toggled.has(playerId);

  function toggle(playerId: string) {
    const next = new Set(toggled);
    if (!next.delete(playerId)) next.add(playerId);
    setToggled(next);
  }

  /**
   * A seated player's card, the settlement page's own. Open, it is their card there as it would
   * be if they left now: their Buy-in record, what they would take out, the time sat and the
   * charges so far. Folded, it is its first row, with the settlement page's line of charges and
   * total under it while 含费 is on.
   */
  function cardOf(player: PlayerLedger): ResultCard {
    const { playerId, netChips, stackChips } = player;
    const cash = chipsToCents(netChips, ratio);
    const name = nameOf(playerId);
    const nameSuffix = nameSuffixOf(playerId);
    const paused = isPaused(playerId);
    return {
      id: playerId,
      name,
      ...(nameSuffix !== undefined && { nameSuffix }),
      ...(paused && { tag: t.game.resultCards.paused }),
      initials: initialsOf(playerId, name),
      hands: "—",
      chips: "—",
      handsCell: hands(player),
      chipsCell: stack(player),
      netChips,
      // Folded or open, the first row is what the chips come to. Charges only count in 合计
      base: cash,
      record: (
        <BuyInRecord
          game={game}
          events={events}
          playerId={playerId}
          leaving={{ chips: stackChips, at: live.now }}
        />
      ),
      lines: chargeLines(game, live.statuses, live.charges, playerId, {
        disabled: waiving || !editable,
        onWaive,
        live: true,
        paused,
      }),
      total: cents(cash - owed((c) => c.playerId === playerId)),
      collapsible: true,
      action: editable && (
        <PlayerActions
          paused={paused}
          pending={pausingId === playerId}
          onPause={() => onPause(playerId, !paused)}
          settle={(short) => (
            <SettleButton
              armed={playerId === armedId}
              short={short}
              onClick={() => settle(playerId)}
            />
          )}
        />
      ),
    };
  }

  function personCard(card: ResultCard) {
    return (
      <PersonCard
        key={card.id}
        card={card}
        currency={currency}
        open={isOpen(card.id)}
        onToggle={() => toggle(card.id)}
        summary={hasFees && withFees}
      />
    );
  }

  /** The insurance seat, which stays in view however the organizer's card is folded. */
  function insuranceRow() {
    return (
      <div className={cn(columnsClass, "min-h-11 text-xs")}>
        <Link
          to="/games/$gameId/insurance"
          params={{ gameId }}
          aria-label={t.game.ledgerPlayers.insure}
          className={cn(insuranceNameClass, "min-h-11")}
        >
          <InsuranceName />
        </Link>
        {!seat ? (
          <>
            {join(INSURANCE_PLAYER_ID, t.game.ledgerPlayers.insuranceBuyIn)}
            {dash("text-center")}
            {dash("text-right")}
            {dash("text-right")}
          </>
        ) : (
          <>
            {/* The seat leaves with the last players at a settle attempt, and comes back here */}
            {!seat.seated && editable ? (
              <button
                type="button"
                aria-label={t.game.ledgerPlayers.insuranceRejoins}
                onClick={() => onReturn(INSURANCE_PLAYER_ID)}
                className={cn(cellButtonClass, "col-span-2 text-highlight")}
              >
                {t.common.rejoin}
              </button>
            ) : (
              <>
                {hands(seat)}
                {stack(seat)}
              </>
            )}
            {net(seat.netChips)}
            <span className="text-right whitespace-nowrap text-highlight">
              {amount(insurance ?? cents(0))}
            </span>
          </>
        )}
      </div>
    );
  }

  /**
   * The rake seat, under the insurance seat. Any tap on the row opens the rake, while the game is
   * still being played.
   */
  function rakeRow() {
    const cells = (
      <>
        <span className={cn(rakeNameClass, "min-h-11")}>
          <RakeName />
        </span>
        <RakeCells chips={rakeTaken} amount={rake} currency={currency} />
      </>
    );
    const rowClass = cn(columnsClass, "min-h-11 w-full text-left text-xs");
    return editable ? (
      <button
        type="button"
        aria-label={readerLabel(
          t.game.ledgerPlayers.editRake,
          rakeTaken.toLocaleString("zh-CN"),
          formatGameAmount(rake, currency),
        )}
        onClick={onRake}
        className={rowClass}
      >
        {cells}
      </button>
    ) : (
      <div className={rowClass}>{cells}</div>
    );
  }

  /**
   * What the organizer has so far, in the settlement page's own card: their chips if they play,
   * the insurance and rake seats, and the wages and table fees charged so far. It folds on its own, apart
   * from the 详细模式 switch.
   */
  function organizerCard() {
    // An organizer who played and left keeps their row, its name, Buy-in and chips in gray
    const hostLeft = host !== undefined && !host.seated;
    const card: ResultCard = {
      id: ORGANIZER_PLAYER_ID,
      name: organizerName,
      hands: "—",
      chips: "—",
      dimmed: hostLeft,
      handsCell: hostLeft ? (
        <span className="text-center text-muted">
          {handChips === undefined ? "—" : host.boughtChips / handChips}
        </span>
      ) : host ? (
        hands(host)
      ) : (
        join(ORGANIZER_PLAYER_ID, t.game.ledgerPlayers.hostJoinsTheGame)
      ),
      chipsCell: hostLeft ? (
        <span className={cn(figureClass, "text-center text-muted")}>
          {breakable(host.cashedOutChips.toLocaleString("zh-CN"))}
        </span>
      ) : host ? (
        stack(host)
      ) : (
        dash("text-center")
      ),
      ...(host && {
        netChips: host.netChips,
        base: chipsToCents(host.netChips, ratio),
        record: (
          <BuyInRecord
            game={game}
            events={events}
            playerId={ORGANIZER_PLAYER_ID}
            {...(host.seated && { leaving: { chips: host.stackChips, at: live.now } })}
          />
        ),
      }),
      ...((showInsurance || showRake) && {
        pinned: (
          <>
            {showInsurance && insuranceRow()}
            {showRake && rakeRow()}
          </>
        ),
      }),
      lines: organizerIncomeLines(game, live.charges),
      total: organizerTotal,
      collapsible: true,
      action:
        host &&
        editable &&
        (host.seated ? (
          <SettleButton
            armed={armedId === ORGANIZER_PLAYER_ID}
            onClick={() => settle(ORGANIZER_PLAYER_ID)}
          />
        ) : (
          <button
            type="button"
            onClick={() => onReturn(ORGANIZER_PLAYER_ID)}
            className="flex min-h-11 items-center"
          >
            <span className={cn(pillClass, "border-line")}>{t.common.rejoin}</span>
          </button>
        )),
    };
    return (
      <PersonCard
        card={card}
        currency={currency}
        open={organizerOpen}
        onToggle={() => setOrganizerOpen(!organizerOpen)}
      />
    );
  }

  // An organizer at the table counts as one of the seated
  const seatedCount = seated.length + (host?.seated ? 1 : 0);

  return (
    <>
      {showOrganizer && (
        <div className="mt-3 flex flex-col gap-2">
          <ColumnTitles
            first={t.game.ledgerPlayers.host}
            firstNote={host && !host.seated ? t.game.ledgerPlayers.left : undefined}
          />
          {organizerCard()}
        </div>
      )}

      {(seated.length > 0 || addPlayer) && (
        <section aria-label={t.game.ledgerPlayers.atTheTable} className="mt-3 flex flex-col gap-2">
          <div className="-mb-2 flex min-h-11 items-center justify-between gap-2">
            <div className="flex items-center">
              <h2 className="font-semibold">{t.game.ledgerPlayers.atTheTable2(seatedCount)}</h2>
              {editable && (
                <button
                  type="button"
                  aria-label={t.game.ledgerPlayers.managePlayers}
                  onClick={() => setManaging(true)}
                  className={cn(headingTargetClass, "grid size-11 place-items-center text-muted")}
                >
                  <UserPen className="size-4" aria-hidden />
                </button>
              )}
            </div>
            {seated.length > 0 && (
              <div className="flex items-center gap-3">
                {hasFees && (
                  <MiniSwitch
                    label={t.game.ledgerPlayers.withCharges}
                    className={headingTargetClass}
                    checked={withFees}
                    onChange={setWithFees}
                  />
                )}
                <MiniSwitch
                  label={t.game.ledgerPlayers.detailedView}
                  className={headingTargetClass}
                  checked={seated.every((p) => isOpen(p.playerId))}
                  onChange={(on) => {
                    setToggled(new Set());
                    onDetailModeChange(on);
                  }}
                />
              </div>
            )}
          </div>
          {seated.length > 0 && (
            <ColumnTitles
              first={t.common.player}
              sort={sort}
              onSort={(column) => setSort(nextSort(sort, column))}
            />
          )}
          {seated.length > 0
            ? sortResultCards(seated.map(cardOf), sort).map(personCard)
            : addPlayer?.("invite")}
          {seated.length > 0 && addPlayer?.("plus")}
        </section>
      )}

      {/* Removing, swapping and adding players: the screen is still being designed */}
      {managing && (
        <Modal title={t.game.ledgerPlayers.managePlayers} onClose={() => setManaging(false)}>
          <p className="text-sm text-muted">
            {t.game.ledgerPlayers.removingReplacingAndAddingPlayersIs}
          </p>
          <button
            type="button"
            onClick={() => setManaging(false)}
            className="mt-3 min-h-11 w-full rounded-xl border border-line font-medium"
          >
            {t.common.close}
          </button>
        </Modal>
      )}

      {/* Folded into one quiet line to begin with, like the game record under it */}
      {left.length > 0 && (
        <section className="mt-2 border-t border-line">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h2>
              <button
                type="button"
                aria-expanded={leftOpen}
                onClick={() => setLeftOpen(!leftOpen)}
                className="flex min-h-11 items-center gap-1 text-sm text-muted"
              >
                {t.game.ledgerPlayers.cashedOut}
                {left.length})
                <ChevronDown
                  className={cn("size-4 transition-transform", leftOpen && "rotate-180")}
                  aria-hidden
                />
              </button>
            </h2>
            {leftOpen && editable && (
              <button
                type="button"
                onClick={onReturnAll}
                className="min-h-11 pl-2 text-xs text-highlight"
              >
                {t.game.ledgerPlayers.allRejoin}
              </button>
            )}
          </div>
          {leftOpen && (
            <ul className={`${listClass} mb-2 border-dashed bg-transparent`}>
              {left.map(({ playerId, boughtChips, cashedOutChips, netChips }) => (
                <li key={playerId} className={`${rowClass} text-muted`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{nameOf(playerId)}</p>
                    <p className="truncate text-xs">
                      {t.game.ledgerPlayers.buyInCashOut(money(boughtChips), money(cashedOutChips))}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-semibold tabular-nums ${netColor(netChips)}`}
                  >
                    {formatSignedChips(netChips)}
                  </span>
                  {editable && (
                    <button
                      type="button"
                      aria-label={t.game.ledgerPlayers.rejoins(nameOf(playerId))}
                      onClick={() => onReturn(playerId)}
                      className={actionClass}
                    >
                      {t.common.rejoin}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
