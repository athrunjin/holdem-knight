import {
  type BasicSettings,
  CURRENCIES,
  type Currency,
  chipsToCents,
  DEFAULT_GAME_SETTINGS,
  type GameSettingsForm as FormValues,
  type GameSettings,
  type InsuranceRule,
  parseChips,
  parseGameSettings,
  parseInsuranceRule,
  parseRake,
  parseTableFee,
  parseWage,
  type RakeRule,
  type SettingsSection,
  type TableFeeRule,
  toGameSettingsForm,
  tryParseMoney,
  type WageRule,
  withSettingsSources,
} from "@holdem-knight/core";
import {
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useState,
} from "react";
import { ChipStack } from "@/components/ChipStack";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import {
  type InsuranceChoice,
  InsuranceSettings,
  initialInsuranceChoice,
  LAST_RULE,
} from "@/components/insurance/InsuranceSettings";
import { TextMenu } from "@/components/TextMenu";
import { useConfigLibrary } from "@/data/config-library";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { formatGameMoney } from "@/lib/currency";
import { BLIND_PICKS, RATIO_PICKS } from "@/lib/game-picks";
import {
  type ChargeChoice,
  DEFAULT_PRESET,
  initialRakeChoice,
  initialTableFeeChoice,
  initialWageChoice,
  LAST_PRESET,
  PresetPicker,
  RakeSettings,
  SaveChargeConfig,
  TableFeeSettings,
  useChargePresets,
  WageSettings,
} from "./ChargeSettings";
import { chipsText, FigureInput, Join, Mark, pointsInputText, pointsText } from "./SetupFigures";

/** What each currency is called as game points, after its mark. */
const POINTS_NAMES: Record<Currency, string> = {
  AUD: t.game.gameSettingsForm.kangarooPts,
  CNY: t.game.gameSettingsForm.pandaPts,
};

/** A currency is listed as its mark and points name, and shown as its mark alone once chosen. */
const CURRENCY_OPTIONS = CURRENCIES.map((currency) => ({
  value: currency,
  label: (
    <>
      <CurrencyIcon currency={currency} className="size-5" />
      {POINTS_NAMES[currency]}
    </>
  ),
  chosen: <CurrencyIcon currency={currency} className="size-5" />,
  name: POINTS_NAMES[currency],
}));

/** Common buy-ins, picked like the ratios and blinds from the chevron at the end of their rows. */
const BUY_IN_PICKS = [50, 100, 200].map((bigBlinds) => ({ bigBlinds, label: `${bigBlinds}BB` }));

/**
 * A row of two figures with their marks, each typed in place. The chevron at its end lists common
 * values, which fill it at once. Its last mark sits where the 积分 row's mark does.
 */
function QuickRow<T extends string>({
  label,
  accessory,
  disabled = false,
  picks,
  value,
  onPick,
  children,
}: {
  label: string;
  /** Sits after the label */
  accessory?: ReactNode;
  disabled?: boolean;
  picks: readonly { readonly value: T; readonly label: string }[];
  /** The pick the row holds now, if any */
  value: T | undefined;
  onPick: (value: T) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-12 items-center px-4 py-1">
      <span className={cn("shrink-0 font-medium", disabled && "opacity-60")}>{label}</span>
      {accessory}
      <div className="flex min-h-11 min-w-0 flex-1 items-center justify-end pl-3 font-medium">
        {children}
      </div>
      {/* Wider than its chevron for a thumb, reaching into the row's padding */}
      <TextMenu
        label={t.game.gameSettingsForm.quick(label)}
        options={picks.map((pick) => ({ ...pick, chosen: <></> }))}
        value={value}
        onChange={onPick}
        align="right"
        disabled={disabled}
        className="relative -mr-4 pr-4 -ml-3 pl-3 after:absolute after:inset-y-0 after:-right-3 after:-left-1"
      />
    </div>
  );
}

interface GameSettingsFormProps {
  initial: FormValues;
  submitLabel: string;
  /** Once the ledger has records the basic settings stay as they are: currency, ratio, blinds and Buy-in */
  basicsLocked?: boolean;
  /** Hides the buy-in setting for older games that already record chips */
  showBuyIn?: boolean;
  /** Insurance needs whole hands, so older games that record chips cannot use it */
  showInsurance?: boolean;
  /** This game's insurance rule. Missing means it is off. */
  initialInsurance?: InsuranceRule | undefined;
  /** Offered as "last time": this game's rule, or the latest game's */
  lastInsurance?: InsuranceRule | undefined;
  /** What to call that rule when it did not come from last time */
  lastInsuranceLabel?: string | undefined;
  /** Once insurance has been sold in this game, it cannot be turned off */
  insuranceLocked?: boolean;
  /** While a hand's insurance is being worked out, its settings are shown and not to be changed */
  insuranceFrozen?: boolean;
  /** This game's table fee. Missing means it is off. */
  initialTableFee?: TableFeeRule | undefined;
  /** Offered as "last time", like the insurance rule */
  lastTableFee?: TableFeeRule | undefined;
  lastTableFeeLabel?: string | undefined;
  /** This game's wages. Missing means they are off. */
  initialWage?: WageRule | undefined;
  /** Offered as "last time", like the insurance rule */
  lastWage?: WageRule | undefined;
  lastWageLabel?: string | undefined;
  /** This game's rake. Missing means it is off. */
  initialRake?: RakeRule | undefined;
  /** Offered as "last time", like the insurance rule */
  lastRake?: RakeRule | undefined;
  lastRakeLabel?: string | undefined;
  /** Once rake has been recorded in this game, it cannot be turned off */
  rakeLocked?: boolean;
  saving: boolean;
  saveFailed: boolean;
  onSubmit: (settings: GameSettings) => void;
  /** Offers saving the entered settings, beside the submit button */
  onSaveConfig?: (settings: GameSettings) => void;
  /** Offered as "last time" for the basic settings, like the insurance rule. Older games may have no Buy-in */
  lastBasics?: LastBasics | undefined;
  lastBasicsLabel?: string | undefined;
  /** The saved configs the "last time" values were taken from, by section */
  lastSources?: LastSources | undefined;
  /** Told whether the settings differ from the ones the form was given, at first and on each change */
  onModifiedChange?: (modified: boolean) => void;
  /** The options as one row each, in one card, whose details open on a tap: a new game's setup */
  optionRows?: boolean;
}

type Option = "insurance" | "wage" | "tableFee" | "rake";

type LastSources = { readonly [Section in SettingsSection]?: string | undefined };

/**
 * The saved config a section's values are claimed for: last time's own while they are last time's,
 * or the one picked. A claim only counts once the values are found to be that config's.
 */
const claimed = (source: string, last: string | undefined) =>
  source === LAST_PRESET || source === LAST_RULE ? last : source;

/** Settings as text for comparing, without which of two tables with the same odds is named. */
function settingsText(settings: GameSettings | null) {
  if (!settings?.insurance) return JSON.stringify(settings);
  const { oddsTableId: _, ...insurance } = settings.insurance;
  return JSON.stringify({ ...settings, insurance });
}

/** The basic settings of a new game with nothing to carry over. */
const DEFAULT_BASICS: BasicSettings = {
  currency: DEFAULT_GAME_SETTINGS.currency,
  smallBlindChips: DEFAULT_GAME_SETTINGS.smallBlindChips,
  bigBlindChips: DEFAULT_GAME_SETTINGS.bigBlindChips,
  chipRatio: DEFAULT_GAME_SETTINGS.chipRatio,
  buyInBigBlinds: DEFAULT_GAME_SETTINGS.buyInBigBlinds,
};

type LastBasics = Omit<BasicSettings, "buyInBigBlinds"> & {
  readonly buyInBigBlinds?: number | undefined;
};

/** Only the basic settings of a game or config, with the default Buy-in where it has none. */
const basicsFrom = (last: LastBasics): BasicSettings => ({
  currency: last.currency,
  smallBlindChips: last.smallBlindChips,
  bigBlindChips: last.bigBlindChips,
  chipRatio: last.chipRatio,
  buyInBigBlinds: last.buyInBigBlinds ?? DEFAULT_GAME_SETTINGS.buyInBigBlinds,
});

const toBasicsForm = (basics: BasicSettings): FormValues => toGameSettingsForm(basics);

/** The basic settings as typed, or null while some are invalid. */
function basicsOf(form: FormValues): BasicSettings | null {
  const parsed = parseGameSettings(form);
  if (!parsed.ok) return null;
  const { currency, smallBlindChips, bigBlindChips, chipRatio, buyInBigBlinds } = parsed.settings;
  return { currency, smallBlindChips, bigBlindChips, chipRatio, buyInBigBlinds };
}

export function GameSettingsForm({
  initial,
  submitLabel,
  basicsLocked = false,
  showBuyIn = true,
  showInsurance = true,
  initialInsurance,
  lastInsurance,
  lastInsuranceLabel = t.game.gameSettingsForm.lastInsuranceSettings,
  insuranceLocked = false,
  insuranceFrozen = false,
  initialTableFee,
  lastTableFee,
  lastTableFeeLabel = t.game.gameSettingsForm.lastTimeChargeSettings,
  initialWage,
  lastWage,
  lastWageLabel = t.game.gameSettingsForm.lastDealerWageSettings,
  initialRake,
  lastRake,
  lastRakeLabel = t.game.gameSettingsForm.lastRakeSettings,
  rakeLocked = false,
  lastBasics,
  lastBasicsLabel = t.game.gameSettingsForm.lastBasics,
  lastSources,
  saving,
  saveFailed,
  onSubmit,
  onSaveConfig,
  onModifiedChange,
  optionRows = false,
}: GameSettingsFormProps) {
  const library = useConfigLibrary();
  const [values, setValues] = useState(initial);
  const [basicsSource, setBasicsSource] = useState(lastBasics ? LAST_PRESET : DEFAULT_PRESET);
  const basicsPresets = useChargePresets(
    "basics",
    lastBasics && basicsFrom(lastBasics),
    lastBasicsLabel,
    DEFAULT_BASICS,
    toBasicsForm,
    basicsOf,
    { source: basicsSource, form: values },
    { lastSource: lastSources?.basics },
  );
  /** Values changed by hand stay with the saved config they started from, or belong to none. */
  const editValues = (next: FormValues) => {
    setValues(next);
    setBasicsSource(basicsPresets.editedSource);
  };
  function pickBasics(id: string, form: FormValues) {
    setBasicsSource(id);
    setValues(form);
  }
  const [insurance, setInsurance] = useState(() =>
    initialInsuranceChoice(initialInsurance, lastInsurance),
  );
  const [tableFee, setTableFee] = useState(() =>
    initialTableFeeChoice(initialTableFee, lastTableFee),
  );
  const [wage, setWage] = useState(() => initialWageChoice(initialWage, lastWage));
  const [rake, setRake] = useState(() => initialRakeChoice(initialRake, lastRake));
  // Which options' details are open under their rows; none at first, and turning one on opens none
  const [opened, setOpened] = useState<ReadonlySet<Option>>(new Set());
  const rowOf = (option: Option) =>
    optionRows
      ? {
          open: opened.has(option),
          onToggle: () => {
            const next = new Set(opened);
            if (!next.delete(option)) next.add(option);
            setOpened(next);
          },
        }
      : undefined;
  /** A change to an option from its block; turned off, its details close. */
  const closingOff =
    <Choice extends { readonly enabled: boolean }>(
      option: Option,
      set: Dispatch<SetStateAction<Choice>>,
    ) =>
    (choice: Choice) => {
      set(choice);
      if (!choice.enabled && opened.has(option)) {
        const next = new Set(opened);
        next.delete(option);
        setOpened(next);
      }
    };
  const ratioAmount = tryParseMoney(values.ratioAmount);
  const ratioChips = parseChips(values.ratioChips);
  const smallBlind = parseChips(values.smallBlindChips);
  const bigBlind = parseChips(values.bigBlindChips);
  const buyIn = parseChips(values.buyInBigBlinds);
  const handChips = bigBlind !== null && buyIn !== null ? bigBlind * buyIn : null;
  // Chips in points, once the ratio is complete
  const inPoints = (value: number | null) =>
    value !== null && ratioChips && ratioAmount
      ? chipsToCents(value, { chips: ratioChips, amount: ratioAmount })
      : null;
  const blindPoints = (value: number | null) => {
    const cents = inPoints(value);
    return cents === null ? null : formatGameMoney(cents, values.currency);
  };
  const handPoints = inPoints(handChips);
  const [buyInInPoints, setBuyInInPoints] = useState(false);
  // What is typed into the hand's chips or points, from which the big blinds are worked out
  const [handDraft, setHandDraft] = useState<string | null>(null);
  const setValue = (field: keyof FormValues) => (text: string) =>
    editValues({ ...values, [field]: text });
  const positive = (value: number | null) => value === null || value <= 0;

  /** The chips a typed hand comes to, from chips or from points by the ratio. */
  function handChipsFrom(text: string) {
    if (!buyInInPoints) return parseChips(text);
    const cents = tryParseMoney(text);
    return cents !== null && ratioChips && ratioAmount ? (cents * ratioChips) / ratioAmount : null;
  }

  /**
   * A typed hand sets the big blinds whenever it comes to a whole number of them, and on leaving,
   * the nearest. Nothing else changes.
   */
  function typeHand(text: string, settle: boolean) {
    const typed = handChipsFrom(text);
    if (typed === null || !bigBlind) return;
    const bigBlinds = typed / bigBlind;
    if (Number.isInteger(bigBlinds) && bigBlinds > 0) {
      editValues({ ...values, buyInBigBlinds: String(bigBlinds) });
    } else if (settle) {
      editValues({ ...values, buyInBigBlinds: String(Math.max(1, Math.round(bigBlinds))) });
    }
  }
  const chipMark = <ChipStack ground="var(--surface)" className="size-5" />;
  const pointsMark = <CurrencyIcon currency={values.currency} className="size-5" />;

  /** The settings everything typed makes, or null while some of it is invalid. */
  function parseAll(of: {
    values: FormValues;
    insurance: InsuranceChoice;
    tableFee: ChargeChoice<Parameters<typeof parseTableFee>[0]>;
    wage: ChargeChoice<Parameters<typeof parseWage>[0]>;
    rake: ChargeChoice<Parameters<typeof parseRake>[0]>;
  }): GameSettings | null {
    const result = parseGameSettings(of.values);
    const rule =
      showInsurance && of.insurance.enabled ? parseInsuranceRule(of.insurance.form) : null;
    const fee = of.tableFee.enabled ? parseTableFee(of.tableFee.form) : null;
    const hourly = of.wage.enabled ? parseWage(of.wage.form) : null;
    const raked = of.rake.enabled ? parseRake(of.rake.form) : null;
    return !result.ok ||
      (rule && !rule.ok) ||
      (fee && !fee.ok) ||
      (hourly && !hourly.ok) ||
      (raked && !raked.ok)
      ? null
      : {
          ...result.settings,
          ...(rule && { insurance: rule.rule }),
          ...(fee && { tableFee: fee.rule }),
          ...(hourly && { wage: hourly.rule }),
          ...(raked && { rake: raked.rule }),
        };
  }

  /**
   * The settings, with the saved configs they belong to, or null while some are invalid. Without the
   * saved configs to hand, the settings name none.
   */
  function validate() {
    const settings = parseAll({
      values,
      insurance,
      tableFee,
      wage,
      rake,
    });
    if (!settings || !library) return settings;
    const takenFrom = Object.fromEntries(
      (
        [
          ["basics", claimed(basicsPresets.selectedId, lastSources?.basics)],
          ["insurance", claimed(insurance.source, lastSources?.insurance)],
          ["tableFee", claimed(tableFee.source, lastSources?.tableFee)],
          ["wage", claimed(wage.source, lastSources?.wage)],
          ["rake", claimed(rake.source, lastSources?.rake)],
        ] as const
      ).flatMap(([section, id]) => (id === undefined ? [] : [[section, id]])),
    );
    return withSettingsSources(settings, takenFrom, library);
  }

  // Against the settings the form was given as they are now, so a config saved from here, or one
  // that takes these values, reads as unchanged at once
  const given = parseAll({
    values: initial,
    insurance: initialInsuranceChoice(initialInsurance, lastInsurance),
    tableFee: initialTableFeeChoice(initialTableFee, lastTableFee),
    wage: initialWageChoice(initialWage, lastWage),
    rake: initialRakeChoice(initialRake, lastRake),
  });
  const entered = parseAll({ values, insurance, tableFee, wage, rake });
  const modified = settingsText(entered) !== settingsText(given);
  useEffect(() => onModifiedChange?.(modified), [modified, onModifiedChange]);

  // Set once starting or saving was tried with something invalid, so the reason is said, until
  // everything is valid again
  const [tried, setTried] = useState(false);
  if (tried && entered !== null) setTried(false);

  /** The settings for going on with, or null after saying that some are invalid. */
  function checked() {
    const settings = validate();
    setTried(settings === null);
    // What is in the way is shown: each option that is on with something invalid opens
    if (settings === null && optionRows) {
      const invalid: Option[] = [];
      if (showInsurance && insurance.enabled && !parseInsuranceRule(insurance.form).ok)
        invalid.push("insurance");
      if (wage.enabled && !parseWage(wage.form).ok) invalid.push("wage");
      if (tableFee.enabled && !parseTableFee(tableFee.form).ok) invalid.push("tableFee");
      if (rake.enabled && !parseRake(rake.form).ok) invalid.push("rake");
      if (invalid.some((option) => !opened.has(option)))
        setOpened(new Set([...opened, ...invalid]));
    }
    return settings;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const settings = checked();
    if (settings) onSubmit(settings);
  }

  const insuranceBlock = (
    <InsuranceSettings
      value={insurance}
      lastRule={lastInsurance}
      lastRuleLabel={lastInsuranceLabel}
      lastSource={lastSources?.insurance}
      locked={insuranceLocked}
      stakes={{ smallBlindChips: smallBlind }}
      row={rowOf("insurance")}
      onChange={closingOff("insurance", setInsurance)}
    />
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="flex max-w-md flex-col gap-6 pb-8">
      <div>
        <div className="rounded-xl border border-line bg-surface">
          {/* Always open, so with no switch; its preset sits where the others' do */}
          <div className="flex min-h-12 items-center justify-between gap-3 px-4 pt-1">
            <span className="font-medium">{t.game.gameSettingsForm.basics}</span>
            {/* Locked, there is nothing a saved setting could change */}
            {!basicsLocked && (
              <PresetPicker
                kind="basics"
                title={t.game.gameSettingsForm.basics}
                choices={basicsPresets.choices}
                source={basicsPresets.selectedId}
                modified={basicsPresets.modified}
                onPick={(preset) => pickBasics(preset.id, preset.form)}
              />
            )}
          </div>
          <div>
            {/* The whole row opens the list, which hangs under the mark at its right */}
            <TextMenu
              label={t.game.gameSettingsForm.currency}
              caption={t.game.gameSettingsForm.currency}
              options={CURRENCY_OPTIONS}
              value={values.currency}
              onChange={(currency) => editValues({ ...values, currency })}
              align="right"
              disabled={basicsLocked}
              className="min-h-12 w-full px-4 py-1 font-medium"
              captionClassName="mr-auto font-medium text-text"
            />
            <QuickRow
              label={t.game.gameSettingsForm.ratio}
              disabled={basicsLocked}
              picks={RATIO_PICKS.map(({ chips: n, label }) => ({ value: String(n), label }))}
              value={ratioAmount === 100 && ratioChips !== null ? String(ratioChips) : undefined}
              onPick={(n) => editValues({ ...values, ratioChips: n, ratioAmount: "1.00" })}
            >
              <FigureInput
                label={t.game.gameSettingsForm.ratioChips}
                value={values.ratioChips}
                onChange={setValue("ratioChips")}
                tidy={chipsText}
                invalid={positive(ratioChips)}
                wholeNumber
                disabled={basicsLocked}
              />
              <Mark>{chipMark}</Mark>
              <Join>=</Join>
              <FigureInput
                label={t.game.gameSettingsForm.ratioCurrency}
                value={values.ratioAmount}
                onChange={setValue("ratioAmount")}
                tidy={pointsInputText}
                invalid={positive(ratioAmount)}
                wide
                disabled={basicsLocked}
              />
              <Mark>{pointsMark}</Mark>
            </QuickRow>
            <QuickRow
              label={t.game.gameSettingsForm.blinds}
              disabled={basicsLocked}
              picks={BLIND_PICKS.map(({ label }) => ({ value: label, label }))}
              value={
                smallBlind !== null && bigBlind !== null ? `${smallBlind}/${bigBlind}` : undefined
              }
              onPick={(pick) => {
                const [small = "", big = ""] = pick.split("/");
                editValues({ ...values, smallBlindChips: small, bigBlindChips: big });
              }}
            >
              <FigureInput
                label={t.game.gameSettingsForm.sb}
                disabled={basicsLocked}
                value={values.smallBlindChips}
                onChange={setValue("smallBlindChips")}
                tidy={chipsText}
                invalid={positive(smallBlind)}
                wholeNumber
                above={blindPoints(smallBlind)}
              />
              <Mark>SB</Mark>
              <Join>/</Join>
              <FigureInput
                label={t.game.gameSettingsForm.bb}
                disabled={basicsLocked}
                value={values.bigBlindChips}
                onChange={setValue("bigBlindChips")}
                tidy={chipsText}
                invalid={
                  positive(bigBlind) ||
                  (smallBlind !== null && bigBlind !== null && bigBlind < smallBlind)
                }
                wide
                wholeNumber
                above={blindPoints(bigBlind)}
              />
              <Mark>BB</Mark>
            </QuickRow>
            {showBuyIn && (
              <QuickRow
                label="Buy-in"
                accessory={
                  <button
                    type="button"
                    aria-label={t.game.gameSettingsForm.theRightSideShowsTapTo(
                      buyInInPoints ? t.game.gameSettingsForm.currency : t.common.chips,
                    )}
                    onClick={() => {
                      setHandDraft(null);
                      setBuyInInPoints(!buyInInPoints);
                    }}
                    // Over the reach of the number after it, which comes close on a narrow screen
                    className="relative z-[1] -my-1 ml-1 grid size-9 shrink-0 place-items-center text-muted after:absolute after:-inset-1"
                  >
                    {buyInInPoints ? (
                      <CurrencyIcon currency={values.currency} className="size-4.5" />
                    ) : (
                      <ChipStack ground="var(--surface)" className="size-4.5" />
                    )}
                  </button>
                }
                disabled={basicsLocked}
                picks={BUY_IN_PICKS.map(({ bigBlinds, label }) => ({
                  value: String(bigBlinds),
                  label,
                }))}
                value={buyIn === null ? undefined : String(buyIn)}
                onPick={(bigBlinds) => editValues({ ...values, buyInBigBlinds: bigBlinds })}
              >
                <FigureInput
                  label={t.game.gameSettingsForm.bigBlindsInOneBuyIn}
                  value={values.buyInBigBlinds}
                  onChange={setValue("buyInBigBlinds")}
                  tidy={chipsText}
                  invalid={positive(buyIn)}
                  wholeNumber
                  disabled={basicsLocked}
                />
                <Mark>BB</Mark>
                <Join>
                  <span aria-hidden className="text-xl leading-none">
                    ⇔
                  </span>
                  <span className="sr-only">{t.common.equals}</span>
                </Join>
                <FigureInput
                  label={
                    buyInInPoints
                      ? t.game.gameSettingsForm.currencyInOneBuyIn
                      : t.game.gameSettingsForm.chipsInOneBuyIn
                  }
                  value={
                    handDraft ??
                    (buyInInPoints
                      ? handPoints === null
                        ? ""
                        : pointsText(handPoints)
                      : handChips === null
                        ? ""
                        : String(handChips))
                  }
                  onChange={(text) => {
                    setHandDraft(text);
                    typeHand(text, false);
                  }}
                  onBlur={() => {
                    if (handDraft !== null) typeHand(handDraft, true);
                    setHandDraft(null);
                  }}
                  tidy={buyInInPoints ? pointsInputText : chipsText}
                  wide
                  wholeNumber={!buyInInPoints}
                  disabled={basicsLocked}
                />
                <Mark>{buyInInPoints ? pointsMark : chipMark}</Mark>
              </QuickRow>
            )}
          </div>
          <div className="px-4">
            <SaveChargeConfig
              kind="basics"
              takenNames={basicsPresets.saved.map((r) => r.name)}
              visible={basicsPresets.isNew(values)}
              base={basicsPresets.base}
              modified={basicsPresets.modified}
              read={() => basicsOf(values)}
              onSaved={setBasicsSource}
            />
          </div>
        </div>
        {basicsLocked && (
          <p className="mt-2 text-sm text-muted">
            {t.game.gameSettingsForm.theLedgerAlreadyHasRecordsSo}
          </p>
        )}
      </div>

      <div
        className={
          optionRows
            ? "flex flex-col divide-y divide-line rounded-xl border border-line bg-surface"
            : "flex flex-col gap-3"
        }
      >
        {showInsurance &&
          (insuranceFrozen ? (
            // A hand is priced by the settings it began with, so they wait for it to end
            <div inert className="opacity-50">
              {insuranceBlock}
            </div>
          ) : (
            insuranceBlock
          ))}
        <WageSettings
          value={wage}
          currency={values.currency}
          lastRule={lastWage}
          lastRuleLabel={lastWageLabel}
          lastSource={lastSources?.wage}
          row={rowOf("wage")}
          onChange={closingOff("wage", setWage)}
        />
        <TableFeeSettings
          value={tableFee}
          currency={values.currency}
          lastRule={lastTableFee}
          lastRuleLabel={lastTableFeeLabel}
          lastSource={lastSources?.tableFee}
          row={rowOf("tableFee")}
          onChange={closingOff("tableFee", setTableFee)}
        />
        <RakeSettings
          value={rake}
          currency={values.currency}
          lastRule={lastRake}
          lastRuleLabel={lastRakeLabel}
          lastSource={lastSources?.rake}
          locked={rakeLocked}
          stakes={{
            smallBlindChips: smallBlind,
            bigBlindChips: bigBlind,
            ratio: ratioChips && ratioAmount ? { chips: ratioChips, amount: ratioAmount } : null,
          }}
          row={rowOf("rake")}
          onChange={closingOff("rake", setRake)}
        />
      </div>

      {saveFailed && (
        <p role="alert" className="text-sm text-highlight">
          {t.common.couldntSaveTryAgain}
        </p>
      )}
      {tried && entered === null && (
        <p role="alert" className="text-sm text-highlight">
          {t.game.gameSettingsForm.someValuesArentValidCheckThe}
        </p>
      )}

      <div className={onSaveConfig ? "grid grid-cols-[1fr_2fr] gap-2" : "grid"}>
        {onSaveConfig && (
          <button
            type="button"
            onClick={() => {
              const settings = checked();
              if (settings) onSaveConfig(settings);
            }}
            className="min-h-12 rounded-xl border border-line px-2 text-sm font-medium text-highlight"
          >
            {t.game.gameSettingsForm.saveGameSettings}
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-accent-text disabled:opacity-60"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
