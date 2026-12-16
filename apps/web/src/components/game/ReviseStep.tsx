import { Modal } from "@/components/insurance/Modal";
import { t } from "@/i18n";

/**
 * Asks before a settled game's results are opened again while transfers are marked: the marks
 * would no longer match the results, so they go.
 */
export function ReviseStep({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={t.gamePages.settlement.editResult} onClose={onClose}>
      <p className="text-sm">{t.gamePages.settlement.transfersHaveBeenMarkedDeleteThose}</p>
      <button
        type="button"
        onClick={onConfirm}
        className="mt-3 min-h-11 w-full rounded-xl bg-accent font-semibold text-accent-text"
      >
        {t.common.ok}
      </button>
      <button
        type="button"
        onClick={onClose}
        className="mt-2 min-h-11 w-full rounded-xl border border-line font-medium"
      >
        {t.common.cancel}
      </button>
    </Modal>
  );
}
