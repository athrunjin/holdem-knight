import { type ChipRatio, type Currency, chipsToCents, parseChips } from "@holdem-knight/core";
import { type FormEvent, useState } from "react";
import { t } from "@/i18n";
import { formatSignedChips } from "@/lib/chips";
import { cn } from "@/lib/cn";
import { formatGameAmount, formatGameMoney } from "@/lib/currency";
import { FormDialog } from "./FormDialog";
import { HandsStepper } from "./HandsStepper";

interface HandsDialogProps {
  title: string;
  initialHands: number;
  /**
   * A change to someone already in view, made in this one dialog: it shows the change and the
   * result as the number moves, and its confirm button names the change and lights only for one.
   */
  review?: { readonly currentHands: number } | undefined;
  handChips: number;
  ratio: ChipRatio;
  currency: Currency;
  saving: boolean;
  saveFailed: boolean;
  onSubmit: (hands: number) => void;
  /** Offered for a player added by mistake, who can still be taken out of the game */
  onRemove?: (() => void) | undefined;
  onClose: () => void;
}

export function HandsDialog({
  title,
  initialHands,
  review,
  handChips,
  ratio,
  currency,
  saving,
  saveFailed,
  onSubmit,
  onRemove,
  onClose,
}: HandsDialogProps) {
  const [value, setValue] = useState(String(initialHands));
  const [issue, setIssue] = useState<string>();
  const hands = parseChips(value);
  const valid = hands !== null && hands > 0;
  const by = valid && review ? hands - review.currentHands : 0;
  const chips = (count: number) => count.toLocaleString("zh-CN");
  const money = (count: number) => formatGameMoney(chipsToCents(count, ratio), currency);
  // With the same minus sign as the chips beside it
  const signedCash = (count: number) =>
    formatGameAmount(chipsToCents(count, ratio), currency, "exceptZero").replace("-", "−");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Enter in the field submits the form even while the button is dimmed for a save under way
    if (saving) return;
    if (!valid) {
      if (!review) setIssue(t.game.handsDialog.enterAWholeNumberOfBuy);
    } else if (!review || by !== 0) {
      onSubmit(hands);
    }
  }

  const stepper = (
    <HandsStepper
      value={value}
      onChange={(next) => {
        setIssue(undefined);
        setValue(next);
      }}
    />
  );

  if (!review) {
    return (
      <FormDialog
        title={title}
        submitLabel={t.common.ok}
        saving={saving}
        saveFailed={saveFailed}
        onSubmit={handleSubmit}
        onClose={onClose}
      >
        <div>
          {stepper}
          {issue && <p className="mt-1 text-sm text-highlight">{issue}</p>}
          {valid && (
            <p className="mt-1 text-sm text-muted">
              {t.game.handsDialog.chips2(chips(hands * handChips), money(hands * handChips))}
            </p>
          )}
          {onRemove && <RemoveButton onRemove={onRemove} />}
        </div>
      </FormDialog>
    );
  }

  const signedHands = `${by > 0 ? "+" : "−"}${Math.abs(by)}`;
  // Green for more chips on the table, red for fewer
  const tone = by > 0 ? "text-win" : "text-loss";

  return (
    <FormDialog
      title={title}
      submitLabel={
        by === 0 ? t.common.confirm : t.game.handsDialog.confirmBy(signedHands, Math.abs(by))
      }
      canSubmit={by !== 0}
      saving={saving}
      saveFailed={saveFailed}
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <div>
        {stepper}
        {/*
          One line in one place: why a value cannot be taken replaces what a hand is. Both are laid
          in one cell, the one not said kept unseen, so the line holds the taller one's height and
          nothing under it moves.
        */}
        <div className="mt-1 grid text-xs">
          <p
            aria-hidden={!valid}
            className={cn("col-start-1 row-start-1 text-muted", !valid && "invisible")}
          >
            {t.game.handsDialog.wholeHands(chips(handChips))}
          </p>
          <p
            role={valid ? undefined : "alert"}
            aria-hidden={valid}
            className={cn("col-start-1 row-start-1 text-highlight", valid && "invisible")}
          >
            {t.game.handsDialog.notWholeHands}
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">{t.game.handsDialog.thisChange}</dt>
          {/* Breaks only between its two parts, never inside a figure */}
          <dd
            className={cn(
              "flex flex-wrap justify-end text-right tabular-nums",
              by === 0 ? "text-muted" : tone,
            )}
          >
            {by === 0 ? (
              "—"
            ) : (
              <>
                <span className="whitespace-nowrap">
                  {t.game.handsDialog.change(
                    signedHands,
                    formatSignedChips(by * handChips),
                    Math.abs(by),
                  )}
                </span>
                <span className="whitespace-nowrap">
                  {t.common.openParen}
                  {signedCash(by * handChips)}
                  {t.common.closeParen}
                </span>
              </>
            )}
          </dd>
          <dt className="text-muted">{t.game.handsDialog.after}</dt>
          <dd className={cn("text-right tabular-nums", !valid && "text-muted")}>
            {valid ? t.game.handsDialog.result(hands, chips(hands * handChips), hands) : "—"}
          </dd>
        </dl>
        {onRemove && <RemoveButton onRemove={onRemove} />}
      </div>
    </FormDialog>
  );
}

function RemoveButton({ onRemove }: { onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="mt-1 inline-flex min-h-11 items-center text-sm text-highlight"
    >
      {t.game.handsDialog.removeFromThisGame}
    </button>
  );
}
