# 0058. A player's games from other hosts are read online, outside the books

- Status: Accepted
- Date: 2026-11-29

## Context

Once an account confirms a record a host assigned it ([ADR 0056](0056-a-record-assigned-to-an-account-by-its-code.md)), it may read that record's copies of the host's settled games ([ADR 0055](0055-a-copy-of-each-game-for-each-player.md), [ADR 0057](0057-a-players-copy-carries-their-card.md)). The organizer wants those games on 我的's Player face, merged with the account's own games as the host's own record, and each of another host's games on a page of its own that shows the player's card from the host's settlement page.

The account's books are its own space, written to the device first ([ADR 0054](0054-account-books-written-to-the-device-first.md)) and kept in a backup. The copies are of other spaces, cut and written by their hosts' apps, and can change or go at any time: a host reopens a game, cancels the assignment, or the account leaves the record.

## Options considered

- **Keep the copies in the account's books**, synced to the device and in its backup, so 我的 has them offline: the books would hold records of other spaces that the account can neither write nor keep current, a backup restored elsewhere would bring back games a host has since taken away, and every repository would have to tell them apart from its own.
- **Read them online, beside the assignments**, in a module of their own outside the `Repository`, as the assignments are read.

## Decision

- **Read online only**, by `apps/web/src/data/player-games.ts`, beside `assignments.ts` and built as it is: no part of the `Repository`, the device database, sync or a backup. A guest, a build that cannot sign in, and an account with no confirmed assignment read nothing.
- **Only the spaces of the account's confirmed assignments are asked for**, `player_game_views` filtered by `organizer_id in (…)`, paged as the repositories page, and **never one of the account's own spaces** (the space of the books in use, and the one kept for the account), even were a confirmed assignment ever to name one. Never without the filter: the policy that lets an owner keep the copies of their own space would answer with all of them. The page of a game refuses the own space the same way, and the merged set leaves out any copy of it whether or not the account has a game of its own there.
- **Each copy is checked** before it is taken in, and one that fails is left out while the rest are kept: it must be of a space asked for, filed under its own IDs (`organizer_id`, `game_id`, `player_id` equal to the copy's), within generous limits on what one host can make the reader take in (rows read per call, the length of the record, the charges, the wage rates, the transfers and the charges let off, and of any text: `COPY_LIMITS`), and parse as a copy. The limits are the reader's only; what a host's app writes is unchanged.
- **A read that gets no answer** keeps what was read before, or is not known, as the assignments' reads are. Its key starts with the assignments', so confirming, declining, leaving or a host's change, which read the assignments again, read the copies again too.
- **The figures are the copies' own.** On 我的 each game's row is the copy's `result` as stored, beside the own summaries' rows, and the totals are worked out by `playerReport` and `playerCurve` in `core`, whose parameters take any game with the fields they read. The read-only page builds the player's card with the settlement page's own builders (`chargeLines`, the split and insurance lines), fed from the copy, so every amount equals the host's settlement to the cent. A copy written without its lines shows the row's figures alone.
- **No migration**: reading needs only the policy that lets a linked account read its copies and the index on `(organizer_id, player_id)`, both in `20261129000000_player_game_views.sql`.

## Consequences

- Opened offline, 我的 shows the account's own games only, with a muted line that other hosts' games need a connection; a read-only page opened offline says the same. Where the connection goes while the app is open, what was read before stays.
- A copy a host takes away (a game reopened, an assignment cancelled or left) is gone at the next read, and its page then says it cannot be seen.
- Nothing of another space ever reaches the account's device storage or its backups; the query cache holds what was read while the app is open.
