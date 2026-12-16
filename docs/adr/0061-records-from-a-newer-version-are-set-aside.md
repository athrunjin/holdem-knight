# 0061. Records from a newer version are set aside: reads are tolerant, writes are strict

- Status: Accepted
- Date: 2026-12-02

## Context

An account's books are read from its space with the backup's schemas (ADR 0044), and the device keeps a
copy it pulls and sends from (ADR 0054). Each row read was checked, and one that did not fit threw for the
whole read. Since 2026.12.02.3 a newer app can delete a game (ADR 0060), which writes `status: "deleted"`,
a value the older `gameSchema` refuses. ADR 0060 expected an older app to leave such a game out of its
lists. It does not get that far.

Measured on 2026-12-02 by running the data layer of 2026.12.02.2 (`d57234b`) in a scratch checkout
against the local Supabase, with one game of the space rewritten as deleted. Observed:

- The pull fails with `StorageError: A record of games is not valid`. `pulled` does not move, and the
  device never sees another device's buy-in in an untouched game: the whole space stops updating, for
  every game. In the app this runs in the background and the error is swallowed (`syncBooks`).
- A step that has to reach the account (`sync.online`) fails with `OnlineOnlyError: A connection is
  needed`, and the step does not run, although the device is online.
- A new device signing in has `pulled() === false`, and its first pull fails the same way, so the books
  cannot open (`openAccountBooks` throws, read as `first-open`).
- Writes still go out. A buy-in appended to the deleted game, from the device's stale copy, is sent and
  kept by the account. A save of that game from the stale copy is sent too, and the account's game is
  `open` again: the older device undid the deletion.

Read in the code, not run: restoring a backup on that version goes through `sync.online` and is refused
the same way; the players' copies are already read with ADR 0055's rule, which leaves them as the device
has them where they cannot be read.

Versions already out cannot be changed. The next new record type or status, the player pause first, would
do the same to every device not yet updated.

## Options considered

- **Never add a type or status again.** Every feature that needs one would have to encode itself in
  what older versions already read. That bends the model to old clients for good.
- **Loose schemas on read** (pass anything through). Pages, `core` and the reconciler would meet shapes
  they do not know: a stack becomes `NaN`, a record line names the wrong thing, and a write back sends a
  record the app cannot vouch for.
- **Set aside what does not fit, and lock what it belongs to.** Each row that fails its schema is left out
  and remembered; the rest is read as before. What the unread record belongs to is kept from being
  written over or made again from a partial ledger.

## Decision

- **Reads are tolerant.** The account's repository reads each row with its schema; a row that does not
  fit is set aside as `{ collection, id, gameId? }`, taken from the row's columns or its `data`, trusting
  nothing beyond strings, and the rest is returned. A plain `list` leaves it out, and `get` returns
  nothing for it; both tell of it. Summaries and players' copies are read per row the same way, a copy
  set aside under its game's ID. A list that cannot be read at all, for want of a connection, still fails.
- **Writes are strict.** Every write is still checked with the schemas, here and in the device's
  repository, unchanged.
- **The pull** goes on with what parsed. A record set aside is not gone from the account: the device's
  own copy of that ID, if any, is kept as it is, neither deleted nor overwritten. The list of records set
  aside is kept on the device per space, as a `setAside` entry of the `meta` table beside `pulled`, in the
  pull's transaction (no new Dexie version). It is replaced at each pull and removed when a pull finds
  none. The first opening and steps that have to reach the account succeed when only records are set
  aside.
- **What is set aside makes of its game:**
  - *unreadable*: a game whose own document was set aside. It is on no list of the device, even where the
    device holds an older copy, and its page shows what a missing game shows.
  - *locked*: a game with a ledger event, an insurance hand, a summary or a players' copy set aside, or
    whose own document was set aside while the device holds an older copy. It is read-only on the device:
    no recording, settings, settlement or insurance, and its summary and copies are not made again from
    it. A summary set aside locks its game because the reconciler would otherwise write the older one
    back.
  - Saved settings set aside (players and what is saved under a name) lock nothing. A save or removal of
    any record whose own ID is set aside is refused in the write's transaction (`SetAsideRecordError`),
    since the device's older copy would replace or delete the newer one. Older copies of set-aside
    rules, configs, odds tables and charge rules are left off their lists; an older copy of a player
    stays shown, so the games it played in still read its name, and cannot be saved.
- **Guards live in the data layer.** The account's repository refuses every write to a locked or
  unreadable game with `LockedGameError`, reading the stored list in the same transaction as the write:
  ledger appends, game saves, insurance hands saved or removed, summaries saved or removed, players'
  copies replaced or removed. New games write new IDs and are not refused. The
  reconciler (`currentSummaries`) skips those games whole: it neither makes nor removes their summaries or
  copies, and shows a summary the device kept for a locked game as it is.
- **Backups.** Export stays allowed, as the refusal alert's 导出备份 is how unsent changes are saved; it
  reads the device's copy, so it lacks the records set aside, and says so where it is offered. Records it
  did read that point at one set aside are left out too, so the file restores (ADR 0009): the account has
  them, as what this device wrote itself is never among them. A game that lacks only a buy-in, say, is
  exported with the rest of its ledger, and comes right as it is merged into the account. Restore is
  refused while anything is set aside (`SetAsideRestoreError`), as `restore_books` adds what is missing and
  could add to a locked game. **Bringing a guest's records in** goes through the same restore and is refused
  the same way (rework 1, overruling the spec's "not refused"): a guest game brought in before may be locked
  now. Its card says 更新后才能带入。 and nothing is brought in.
- **The host's own record.** `players.ensure` reads the list in its transaction: where the account's own
  record is set aside, the device returns its own copy if it has one, and otherwise makes and sends nothing
  (the call fails with `SetAsideRecordError`, which the caller lets go, so the players list has no own record
  until the device updates). On the account's side, `ensure` takes a row kept in a form it cannot read as
  kept, tells of it as set aside and returns, so a queued `ensure` is never retried for ever. It is the only
  change the outbox sends that reads a record back; `playerViews.replace` reads back only the `player_id`
  column, which no schema checks.
- **Copies that cannot be read** on a pull leave what the last pull set aside of them in the stored list as
  it was, so a game a copy locks stays locked until a pull reads the copies again. The pull also notes that the copies
  were not read (`copiesUnread` in `meta`): until a pull reads them, no copy is written or removed for any
  game, as the device cannot know which games have newer copies it has never seen. The guard refuses in the
  write's transaction (`CopiesUnreadError`), and the reconciler skips the copies quietly. It locks no game and
  shows no notice by itself.
- **Guests are untouched**: their books are on one device, with no pull, so nothing is ever set aside.
- **The rule for every later change.** A new record type, status or enum value is safe for devices from
  this version on: they set it aside and lock what it belongs to. A pull request that adds one says in its
  description what an older device then shows.

## Consequences

- Versions before this one are helped only by updating. Until a device updates, it behaves as measured
  above, and can still write over a newer record from its stale copy.
- **Known limit:** an unknown *field* on a record that otherwise parses is dropped on read (`z.object`
  strips keys it does not know), and a later save of that record from this device writes it without the
  field. A newer version that adds a field whose loss matters has to make it a value an older schema
  refuses, or accept the loss.
- **Known limit:** a new table, or a new `collection` of saved settings, is never read by an older version
  at all (it does not ask for it), so nothing of it is set aside and it locks nothing.
- **Known limit:** a set-aside ledger event or insurance hand whose row has no usable game ID locks nothing.
  In the database this cannot arise today: `ledger_events.game_id` and `insurance_hands.game_id` are
  `generated always as (data ->> 'gameId') stored not null`, with a foreign key to `games`
  (`20261120000000_accounts_and_books.sql`), so every row names an existing game.
- **Known limit:** the insurance flows write several times in a row (events, then the hand); a pull that
  locks the game between two of those writes stops the flow half-way, the later write refused.
- **Known limit:** after the app updates, a lock stays until the first pull that reads everything, so a device
  that updates while offline stays locked until it is online again. A change queued before the pull that brought
  the newer record is still sent, since the queue is sent before the pull, and a whole-document save then
  replaces the newer record, as it does between two current devices, until records carry last-changed times.
- A locked game shows its figures as the device last had them, without the records it cannot read; they
  are not money the device can settle on, which is why it cannot.
- A record set aside today is read in full once the device updates and its next pull finds nothing to set
  aside: the list empties, and the games open again.
