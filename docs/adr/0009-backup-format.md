# 0009. Versioned JSON backups, and restore only adds records

- Status: Accepted
- Date: 2026-11-04

## Context

Guest data exists only on the device and is lost when changing devices or clearing the browser, so JSON backups are needed. The ledger is append-only (ADR 0005),
so a restore must not rewrite existing events. Backup files can also be edited by hand, so they have to be validated on load.

## Options considered

- Clear local data and write the backup: simple, but choosing the wrong file loses newer local data.
- Overwrite records with the same ID: rewrites ledger events, breaking append-only.
- **Merge by ID, adding only**: loses no data and rewrites no existing records.

For validation, hand-written checks are easy to get wrong. Zod is the project's chosen validation library, and this is its first use.

## Decision

- File structure: `format`, `version`, `exportedAt`, plus `games`, `players` and `ledgerEvents`.
- `Repository` gains `backup.exportAll` and `backup.restore`. A restore runs in one transaction: everything is written or nothing is.
- Records whose ID already exists stay as they are and count as skipped.
- `apps/web` depends on `zod` to validate files. Backups newer than the current version are rejected, as are files with an event of a player who is not in them: without it the game's chips would not add up.
- Loose records, which point at nothing in the file, do not stop the rest (2026-12-17; a file with one used to be rejected whole). They are events and insurance hands of a missing game, and reversals and insurance results of an event that is missing or loose itself. An export leaves them out, and a restore skips them and says how many, as files already exported have them. A device holds such records where a newer version wrote what they point at ([ADR 0061](0061-records-from-a-newer-version-are-set-aside.md)).
- An export reads every list in one transaction, so a pull or another tab's write is in it whole or not at all. The books are read ahead of the tap, which iOS wants the share to come straight from, and again each time they change, so the file holds what they hold at the tap.

## Consequences

- If one game is edited separately on two devices, a restore doesn't merge game settings or status and the local copy wins. Ledger events have different IDs and do merge. A settled game that gains events this way has its results worked out again, or keeps the ones last confirmed where the merged ledger gives none ([ADR 0049](0049-settled-games-keep-a-summary.md)).
- Players created separately on different devices have different IDs, so a restore can produce duplicate names.
- Future data structure changes must raise `version` and add upgrade logic to parsing.
- Zod is only in `apps/web` for now, so `core` still has no dependencies.
