# 0060. A deleted game is a status of its document, kept and not shown

- Status: Accepted. What it expects of an older app signed in to an account is corrected by [0061](0061-records-from-a-newer-version-are-set-aside.md)
- Date: 2026-12-02

## Context

An organizer could not delete a game. A game started by mistake, a test, or one played twice stayed on
牌局 for good, and a settled one counted in 收益, 转账 and every player's results. The organizer decided
on 2026-12-02 that any game can be deleted, open, settling or settled: by swiping its row left on 牌局's
Host face, or from its settings or settlement page, and confirming. A deleted game shows nowhere. There is
no 最近删除 page and no restore yet.

The ledger is append-only (ADR 0005), a settled game keeps a summary that reports read (ADR 0049), and its
players read copies cut from that summary (ADR 0055). The site is live, so an older app, still open on a
phone or holding unsent changes in its outbox (ADR 0054), reads the same books for a while.

## Options considered

- **Removing the game's records.** The repository can remove a game with its ledger and hands, and the
  database cascades. It cannot be undone, a restore later would have nothing to bring back, and an older
  app holding an unsent change of the game would write it again with no ledger behind it.
- **A flag beside the status** (`deleted: true`, the status left as it was). An older app knows nothing
  of the flag: it would list the game on 牌局 again, keep its summary and copies, and count it in 收益,
  转账 and the players' results. Every reader of games would have to learn the flag first.
- **A status of its own** (`status: "deleted"`). Every list, report and reconciler on `main` reads games
  by the three statuses it knows: 牌局 lists `open`, `settling` and `settled` games by name, and the
  summaries and copies are kept for `settled` games alone and removed for any other. An older app
  therefore leaves a deleted game out of its lists and reports, and takes its summary and copies away,
  without knowing the word.

## Decision

- `GameStatus` gains `deleted`, and a game gains `deleted: { at, from }`, when it was deleted and the
  status it had then. `status` is the only truth: a game is deleted exactly when its status is
  `deleted`, and a `deleted` record left on a game of another status is ignored.
- `deleteGame(game, now)` in `core` sets both, stops a running clock as settlement does, and keeps every
  other field, the settlement time, the marks on transfers and the options among them. A game already
  deleted is left as it is. The ledger is not touched: nothing is appended, reversed or removed.
- The app deletes the game as it is stored at that moment, not the copy a page last read, so a page
  that has not caught up writes nothing older over it. It saves the deleted game as any change of a
  game is saved, so it holds for a guest, in an account and offline through the outbox. Its summary
  and its players' copies are removed at once, each on its own; one that cannot be removed then is
  removed by the reconciler (`currentSummaries`), which keeps them for settled games alone.
- The app's reads of games (`useGames`, `useGame`) leave a deleted game out, so a game page shows what it
  shows for a game that is not there. The repositories still list and return it, and backups carry it.
- The backup format goes to version 16, which accepts the status and the record. An older app answers a
  version 16 file with `newer-version` rather than `invalid`. A guest's books brought into an account
  carry a deleted game as it is, and the counts of games the card shows leave it out.
- Nothing in the database changes: `games.status` is generated from the document with no check, the
  games' policy does not read it, and the count of a record's games for an assigned account is taken
  from the summaries, which a deleted game no longer has.

## Consequences

- A deleted game can be restored later by setting its status back to `deleted.from`, with its ledger
  whole. No page offers it yet.
- Restoring a backup made before the deletion does not bring the game back: a restore only adds
  records (ADR 0009), and the game's ID is still in the books, so it is skipped.
- 上次 on 新牌局 now reads from the latest game that is not deleted, since it reads the games through
  `useGames`.
- What an older app does with a deleted game, read on `main` before this change. It holds for a guest's books; an account's are checked as they are read, so an app before 2026.12.02.4 stops taking in the whole space ([ADR 0061](0061-records-from-a-newer-version-are-set-aside.md)):
  - Its lists, reports, player pages and 我的 leave the game out, and its reconciler removes the game's
    summary and copies. Its suggestions of recent players and of the last game's settings can still draw
    on a deleted game.
  - Opened on the game's own URL, its table page treats the game as open and its settlement page can
    confirm it; either writes its own status back over the deletion (`settling` or `settled`), and an
    unsent change of the game in its outbox does the same when it is sent. **A known limit until records
    carry last-changed times:** the game shows again with a leftover `deleted` record, which is ignored.
    Nothing is lost, and the organizer can delete it again.
  - A backup it exports from books holding a deleted game is stamped version 15 with a status it does
    not know, so it calls its own file invalid on restore; this version reads the file.
  - It brings a guest's books into an account unparsed, so a deleted guest game arrives deleted; its
    card counts the game among those brought.
- Every reader of games outside `useGames` and `useGame` that should not see a deleted game has to leave
  it out itself, as the suggestions of recent players do.
