import { ForeignOrganizerError } from "@holdem-knight/core";
import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useCallback, useRef, useState } from "react";
import { InfoButton } from "@/components/InfoButton";
import { repository, useSetAside } from "@/data";
import { parseBackup, serializeBackup } from "@/data/backup";
import { SetAsideRestoreError } from "@/data/set-aside";
import { OnlineOnlyError } from "@/data/sync";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { shareFile } from "@/lib/share";

const rowClass =
  "flex min-h-12 min-w-0 flex-1 items-center px-4 text-left font-medium disabled:opacity-60";

type Status = { tone: "ok" | "error"; text: string };

/** Every record of the books in use, for a backup */
function readBackup() {
  const all = repository.backup.exportAll();
  // A read that fails is reported when the backup is asked for, not before
  all.catch(() => {});
  return all;
}

/**
 * Exporting a backup of the books in use, as a file shared or saved from the device: 我的's 导出备份
 * row, and the refusal alert's at the top of any page (ADR 0054). What failed is told as text.
 */
export function useBackupExport() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  // Read the data ahead of time: the system share must come directly from a tap, and iOS may refuse it if the database is read after the tap
  const [backup, setBackup] = useState(readBackup);

  async function exportBackup() {
    setBusy(true);
    setFailed(undefined);
    try {
      const now = new Date();
      const text = serializeBackup(await backup, now.getTime());
      const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
      await shareFile(
        new Blob([text], { type: "application/json" }),
        `holdem-knight-backup-${day}.json`,
      );
    } catch (error) {
      setFailed(t.me.backup.exportFailed(error instanceof Error ? error.name : ""));
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    failed,
    exportBackup,
    /** Reads the books again ahead of the next export, once they have changed */
    reread: useCallback(() => setBackup(readBackup()), []),
    /** Puts away what a failed export said */
    dismiss: () => setFailed(undefined),
  };
}

/**
 * Two rows of the settings page's data card, to export and to restore a backup of the books in use: the
 * guest's, which exist only on this device, so are backed up before changing devices or clearing
 * the browser, or the account's, as a copy to keep. What came of it shows under them.
 */
export function BackupSection({
  account,
  first = false,
}: {
  account: boolean;
  /** The first rows of their card, with no rule over them */
  first?: boolean;
}) {
  const text = t.me.backup;
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const exporting = useBackupExport();
  const [importing, setImporting] = useState(false);
  const [imported, setStatus] = useState<Status>();
  // Records a newer version wrote, which this device cannot read (ADR 0061)
  const setAside = useSetAside().any;
  const busy = exporting.busy || importing;
  const status: Status | undefined = exporting.failed
    ? { tone: "error", text: exporting.failed }
    : imported;

  function handleExport() {
    setStatus(undefined);
    void exporting.exportBackup();
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    exporting.dismiss();
    setImporting(true);
    setStatus(undefined);
    try {
      const parsed = parseBackup(await file.text());
      if (!parsed.ok) {
        setStatus({
          tone: "error",
          text: parsed.issue === "newer-version" ? text.newerVersion : text.unreadable,
        });
        return;
      }
      const result = await repository.backup.restore(parsed.data);
      await queryClient.invalidateQueries();
      exporting.reread();
      const restored =
        result.skipped === 0
          ? text.restored(result.added)
          : account
            ? text.restoredSkippingAccount(result.added, result.skipped)
            : text.restoredSkippingGuest(result.added, result.skipped);
      setStatus({
        tone: "ok",
        text: parsed.leftOut ? restored + text.leftOut(parsed.leftOut) : restored,
      });
    } catch (error) {
      setStatus({
        tone: "error",
        text:
          error instanceof SetAsideRestoreError
            ? text.updateFirst
            : error instanceof OnlineOnlyError
              ? error.reason === "offline"
                ? text.offline
                : text.unsent(error.unsent)
              : error instanceof ForeignOrganizerError
                ? account
                  ? text.foreignAccount
                  : text.foreignGuest
                : account
                  ? text.failedAccount
                  : text.failedGuest,
      });
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <div className={cn("flex items-center", !first && "border-t border-line")}>
        <button type="button" disabled={busy} onClick={handleExport} className={rowClass}>
          {text.export}
        </button>
        {/* Its own target beside the row's, at the row's end */}
        <span className="mr-1 shrink-0">
          <InfoButton
            title={text.title}
            text={account ? text.bodyAccount : text.bodyGuest}
            target
          />
        </span>
      </div>
      {/* Drawn up into the row above, it lets taps through to the export button under it */}
      {setAside && (
        <p className="pointer-events-none -mt-2 px-4 pb-3 text-xs text-muted">{text.leavesOut}</p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          // Refused before a file is chosen: what it adds could belong to a locked game
          if (setAside) {
            exporting.dismiss();
            setStatus({ tone: "error", text: text.updateFirst });
            return;
          }
          fileInput.current?.click();
        }}
        className={cn(rowClass, "w-full border-t border-line")}
      >
        {text.restore}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        aria-label={text.chooseFile}
        onChange={handleImport}
        className="hidden"
      />
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={cn(
            "border-t border-line px-4 py-3 text-sm",
            status.tone === "error" && "text-highlight",
          )}
        >
          {status.text}
        </p>
      )}
    </>
  );
}
