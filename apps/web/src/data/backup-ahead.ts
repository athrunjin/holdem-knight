import type { BackupData, Repository } from "@holdem-knight/core";
import { liveQuery } from "dexie";

/**
 * Reads a set of books whole for a backup, and again each time they change: by a write here or in
 * another tab, or by a pull. Each read is handed over as it starts, so whoever asks
 * during one waits for it and is never given the books from before the change.
 */
export function watchBackup(
  books: Pick<Repository, "backup">,
  reading: (data: Promise<BackupData>) => void,
): () => void {
  const subscription = liveQuery(() => {
    const data = books.backup.exportAll();
    reading(data);
    return data;
    // A read that fails is told of when the backup is asked for, not before
  }).subscribe({ error: () => undefined });
  return () => subscription.unsubscribe();
}
