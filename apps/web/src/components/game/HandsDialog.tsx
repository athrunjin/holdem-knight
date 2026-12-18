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

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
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

  const shown = valid ? hands : review.currentHands;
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
        {/* One line in one place: why a value cannot be taken replaces what a hand is */}
        <p
          role={valid ? undefined : "alert"}
          className={cn("mt-1 text-xs", valid ? "text-muted" : "text-highlight")}
        >
          {valid
            ? t.game.handsDialog.wholeHands(chips(handChips))
            : t.game.handsDialog.notWholeHands(chips(handChips))}
        </p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">{t.game.handsDialog.thisChange}</dt>
          <dd className={cn("text-right tabular-nums", by === 0 ? "text-muted" : tone)}>
            {by === 0
              ? "—"
              : t.game.handsDialog.change(
                  signedHands,
                  formatSignedChips(by * handChips),
                  formatGameAmount(chipsToCents(by * handChips, ratio), currency, "exceptZero"),
                  Math.abs(by),
                )}
          </dd>
          <dt className="text-muted">{t.game.handsDialog.after}</dt>
          <dd className="text-right tabular-nums">
            {t.game.handsDialog.result(shown, chips(shown * handChips), shown)}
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
