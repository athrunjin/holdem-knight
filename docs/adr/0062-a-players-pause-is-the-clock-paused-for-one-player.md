# 0062. A player's pause is the game clock paused for that one player

- Status: Accepted
- Date: 2026-12-02

## Context

Table fees and wages count each player's time at the table while the game clock runs (ADR 0023,
0025, 0027). A player who stays seated but steps away (a meal, a phone call, sitting out a few
orbits) keeps counting, and the only way to stop it was to cash them out and bring them back, which
writes a leave and a return into their Buy-in record and moves nothing else.

On 2026-12-02 the organizer decided that a seated player's time can be paused from their card on the
game page and resumed again, with the player staying at the table. While paused, neither their wage
nor their table fee time runs.

Two questions came with it. Whether the game's own timeline (when 开局 X 小时后 begins, the game-time
and local-time segments) should move for a paused player: the organizer answered on 2026-12-02 that
it stays the game's, the same for the whole table. And where a pause is kept, given ADR 0061's limits:
an unknown field on a record an older version otherwise reads is dropped on read, and a new table is
never read at all.

## Options considered

- **A field of the game**, such as a list of paused spans per player. An older version strips the
  field on read and writes the game back without it (ADR 0061's known limit): the pauses would be
  lost by any save from a device not yet updated, silently, and the charges with them.
- **A table of its own.** An older version never reads it, so nothing is set aside and nothing is
  locked: such a device would settle the game charging the paused time.
- **Ledger events of new types.** An older version from 2026.12.02.4 on sets them aside and locks
  the game (ADR 0061), so it can neither settle without them nor write over them. Pauses are then
  append-only like everything else in the ledger (ADR 0005), and undone the same way.
- Moving the game's timeline for the paused player: their after-hours rate would start later than
  their neighbor's at the same table, and the local-time segments would stop meaning a time of day.

## Decision

- **The rule.** A player's paused time is taken out of their time at the table, exactly as time the
  game clock is paused is: their counted time is their sessions, less their paused spans, within the
  clock's runs. Their billing units and the table fee's threshold count what is left. With the game
  clock paused as well, nothing counts twice. A clock from before runs were kept (ADR 0023) still
  takes the paused spans out.
- **The game's timeline stays the game's.** When the after-hours rate begins, the game's start, the
  first player sitting down (for an older clock), and the game-time and local-time segments are read
  from the clock and the unpaused sessions alone. A player's pause never moves them, so a paused
  player switches rate at the same moment as an unpaused one.
- **Events.** `SeatPauseEvent`: `type` `seat_pause` or `seat_resume`, `playerId`, and nothing else.
  No chips; no field of `Game` changes. Backups go to version 17.
- **Who is paused** (`pausedSpans` in `core`): pauses and resumes that are reversed are left out
  first, wherever the reversal stands, so undoing one counts as never having written it. The rest
  replay in ledger order with the seat changes, the seat changes of a timestamp first. A pause while
  already paused or not seated does nothing; so does a resume while not paused. The insurance and rake
  seats and the organizer are never paused.
- **Undo, leaving and returning.** A pause is undone by a reversal of it, after which time counts as
  if it had never been written; a resume is an event of its own, never a reversal. No page writes a
  reversal of either yet: a pause tapped by mistake is resumed at once. A pause ends when the player
  stops being seated, by a cash-out or by every record being taken back, and sitting down again (返回
  or a new buy-in) starts unpaused, with no event written for it. A player removed as a mistake is
  removed as before: the pause does not block it, and with no sessions left their pauses count for
  nothing.
- **Nothing else moves.** Stacks, Buy-ins, nets, chip conservation, insurance, rake and the settlement
  of chips are untouched by these events; only time charges change, and only in games holding them.
- **The record.** The game record gains `pause`, `resume`, `pause_undo` and `resume_undo`, with no
  chips, leaving out a pause or resume that did nothing when written as it leaves out a doubled
  reversal. **Pause lines are left out of players' copies for now**, so a copy stays one an older app
  can read; the copies' charges follow the settlement as before.

## What an older device shows

- **2026.12.02.4 and later, not yet updated** (ADR 0061): the pause and resume events are set aside on
  the next pull, which still succeeds, and the game holding them is locked: read-only, its figures
  marked as possibly incomplete, and the device asks to be updated. It cannot record in, settle or
  change that game, so it cannot settle it without the pauses. Every other game of the space reads,
  records and settles as before, and steps that have to reach the account run. Measured on
  2026-12-02 by running the data layer of `3006679` against the local Supabase (`gan-harness/old-client/`
  on the branch that made this change, not kept in the repository), and kept by
  `apps/web/src/data/older-devices.test.ts`.
- **Before 2026.12.02.4**: once any device of the account writes a pause, the whole space can no
  longer be read on such a device until it updates, as measured for a deleted game in ADR 0061: every
  pull fails, steps that need the account are refused as if offline, and a first sign-in cannot open
  the books. It can still send writes from its stale copy.

## Consequences

- Charges in a game with pauses can only go down for the paused player under a wage of one rate and a
  table fee. Under segment rules with rounding a pause can, like a clock pause today, move a unit to
  another rate; that is the rule, not an error.
- Every device of an account has to be on this version or later to work in a game that has a pause.
  The release that adds it says so.
- The paused spans are worked out from the ledger each time, like the sessions; nothing is stored.
- **Known limit:** the game record decides whether a pause or resume did something from the ledger as
  it stood when the event was written. Where two devices each wrote a pause and the first is later
  undone by a reversal, the second takes effect in the counted time but stays off the record. Nothing
  writes a pause reversal in this version.
- A player's copy of a settled game does not show when they were paused. Showing it later means adding
  the kinds to the copies' schema, which an app before that version could then not read.
