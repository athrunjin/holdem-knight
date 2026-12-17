import { t } from "@/i18n";
import { useAppUpdate } from "./app-update";

/**
 * Prompts for a refresh when a new version is ready. Never forces it during a game; the organizer
 * chooses when. 稍后 hides the toast only: the settings' 版本更新 row still offers the refresh.
 */
export function UpdatePrompt() {
  const { needRefresh, toastHidden, hideToast, refresh } = useAppUpdate();

  if (!needRefresh || toastHidden) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-2xl bg-text px-4 py-3 text-sm text-bg shadow-lg md:bottom-6 md:left-auto md:w-96"
    >
      <span className="flex-1">{t.shell.update.ready}</span>
      {/* Both buttons are drawn small, and their tap targets reach past them to 44px */}
      <button
        type="button"
        className="relative px-2 py-1 text-bg/70 after:absolute after:inset-x-0 after:-inset-y-2"
        onClick={hideToast}
      >
        {t.shell.update.later}
      </button>
      <button
        type="button"
        className="relative rounded-lg bg-bg px-3 py-1.5 font-semibold text-text after:absolute after:inset-x-0 after:-inset-y-1.5"
        onClick={refresh}
      >
        {t.common.refresh}
      </button>
    </div>
  );
}
