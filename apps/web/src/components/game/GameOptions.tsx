import { chipsToCents, type Game } from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import type { Ref } from "react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { GAME_OPTIONS, type GameOption } from "@/lib/game-history";
import type { Tone } from "@/lib/tone";

/** What a game can charge or offer: each one's name, and its color while it is on. */
export const OPTION_MARKS: Record<GameOption, { label: string; tone: Tone; className: string }> = {
  insurance: {
    label: t.game.gameOptions.insuranceTag,
    tone: "highlight",
    className: "text-highlight",
  },
  wage: { label: t.common.dealerWage, tone: "win", className: "text-win" },
  tableFee: { label: t.common.timeCharge, tone: "win", className: "text-win" },
  rake: { label: t.common.rake, tone: "win", className: "text-win" },
};

/** A game's options as a header reads them: whichever of its rules are set. */
type OptionsOf = Pick<Game, GameOption>;

/** The options in their fixed order, each on or off; `shown` leaves out the ones not listed. */
export function gameOptions(game: OptionsOf, shown: readonly GameOption[] = GAME_OPTIONS) {
  return GAME_OPTIONS.filter((option) => shown.includes(option)).map((option) => ({
    ...OPTION_MARKS[option],
    // As `hasOption` has it, for what a header is given of a game
    on: game[option] !== undefined,
  }));
}

/** The options of a game that are on, in their fixed order. */
export const optionsOn = (game: OptionsOf): GameOption[] =>
  GAME_OPTIONS.filter((option) => game[option] !== undefined);

/**
 * The options that are on as a game's row names them: a small block of colored words that only
 * remind the reader they were on, on one line, or two by two where there are four and the row
 * says so (`inLine` false), filling by rows in their fixed order. It takes its own narrow width
 * and never grows; with none, nothing.
 */
export function GameOptionBlock({
  options,
  inLine = true,
  ref,
}: {
  options: readonly GameOption[];
  inLine?: boolean;
  ref?: Ref<HTMLSpanElement>;
}) {
  if (options.length === 0) return null;
  return (
    <span
      ref={ref}
      className={cn(
        "grid shrink-0 gap-x-1.5 gap-y-px text-[11px] leading-[14px] font-medium whitespace-nowrap",
        options.length === 4 && !inLine ? "grid-cols-[auto_auto]" : "grid-flow-col",
      )}
    >
      {options.map((option) => (
        <span key={option} className={OPTION_MARKS[option].className}>
          {OPTION_MARKS[option].label}
        </span>
      ))}
    </span>
  );
}

/** A game page's title: the blinds in chips. */
export function GameTitle({ game }: { game: Pick<Game, "smallBlindChips" | "bigBlindChips"> }) {
  return `${game.smallBlindChips} / ${game.bigBlindChips}`;
}

/** What the blinds are worth in the game's currency, spaced like the title and without needless cents. */
type BlindsOf = Pick<Game, "smallBlindChips" | "bigBlindChips" | "currency" | "chipRatio">;

export function blindsCash(game: BlindsOf) {
  const { smallBlindChips, bigBlindChips, currency, chipRatio } = game;
  const cash = (chips: number) => formatGameMoney(chipsToCents(chips, chipRatio), currency);
  return `${cash(smallBlindChips)} / ${cash(bigBlindChips)}`;
}

/** Beside a game page's title: the currency, then what the blinds are worth in it. */
export function GameBlindsCash({ game }: { game: BlindsOf }) {
  return (
    <p className="flex items-center gap-1 text-sm whitespace-nowrap text-muted tabular-nums">
      <CurrencyIcon currency={game.currency} className="size-4.5" />
      <span>{blindsCash(game)}</span>
    </p>
  );
}

/** Display only, so a Buy-in that is not a whole number of big blinds rounds to one decimal. */
export function buyInBigBlinds(handChips: number, bigBlindChips: number) {
  return (handChips / bigBlindChips).toLocaleString("zh-CN", { maximumFractionDigits: 1 });
}

/** The icon takes its own small room in the line, and the tap target reaching past it is 44px. */
const settingsClass = "relative size-4 shrink-0 text-muted after:absolute after:-inset-3.5";

/** Where the settings icon leads: to the settings page, or to the game's rules shown on this page. */
export type GameSettingsAction =
  | { readonly kind: "edit" }
  | { readonly kind: "view"; readonly open: boolean; readonly onToggle: () => void };

/**
 * The line under a game page's title: the Buy-in in big blinds, then every option in a fixed
 * order, with the ones the game does not use struck through in gray so the line never changes
 * shape, and the settings icon last. Its parts wrap sooner than overlap.
 */
export function GameOptionLine({
  game,
  settings,
  shown,
}: {
  game: Pick<Game, "id" | "handChips" | "bigBlindChips"> & OptionsOf;
  /** Missing where the settings can be neither changed nor shown. */
  settings?: GameSettingsAction | undefined;
  /** The options the line lists, all of them where missing. */
  shown?: readonly GameOption[];
}) {
  const { id: gameId, handChips, bigBlindChips } = game;
  const icon = <Settings className="size-4" aria-hidden />;
  return (
    <p className="flex min-h-5 flex-wrap items-center gap-x-1 text-xs">
      {handChips !== undefined && (
        <span className="font-semibold tabular-nums">
          {buyInBigBlinds(handChips, bigBlindChips)}BB
        </span>
      )}
      {gameOptions(game, shown).map(({ label, on, className }) => (
        <span key={label} className={on ? cn("font-medium", className) : "text-muted line-through"}>
          {/* A reader hears which options are off, which the strike only shows */}
          {label}
          {!on && <span className="sr-only">{t.game.gameOptions.off}</span>}
        </span>
      ))}
      {settings?.kind === "edit" && (
        <Link
          to="/games/$gameId/settings"
          params={{ gameId }}
          aria-label={t.game.gameOptions.editSettings}
          className={settingsClass}
        >
          {icon}
        </Link>
      )}
      {settings?.kind === "view" && (
        <button
          type="button"
          aria-label={t.game.gameOptions.viewSettings}
          aria-expanded={settings.open}
          onClick={settings.onToggle}
          className={cn(settingsClass, settings.open && "text-highlight")}
        >
          {icon}
        </button>
      )}
    </p>
  );
}
