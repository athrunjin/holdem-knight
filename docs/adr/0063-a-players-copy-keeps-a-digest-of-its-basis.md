# 0063. A player's copy keeps a digest of its summary's basis

- Status: Accepted
- Date: 2026-12-16

## Context

A player's copy of a settled game kept the basis of the summary it was cut from, so the host's app could tell a copy that is out of date ([ADR 0055](0055-a-copy-of-each-game-for-each-player.md)). A summary's basis ([ADR 0049](0049-settled-games-keep-a-summary.md)) holds the collector saved on the game and lists every transfer marked as made or as a bad debt, as `from>to:amount`. In every player's copy that did two things:

- It grew with each transfer marked, by some 55 characters where the host collects and 80 where a player does. The reading side leaves out a copy with any text over 200 characters (`COPY_LIMITS`), so after two to four marks every copy of the game was left out, and the game went missing from the results of every player linked to it, with nothing said.
- It gave each player the record IDs and amounts of transfers they are no part of, which ADR 0055 itself keeps out of a copy.

## Options considered

- Raise the limit, or leave the basis out of it, on the reading side: the game comes back, and the other players' transfers stay in the copy.
- A digest as the basis of the summary too: one form for both, but every summary is made again, and only the host reads a summary.
- **A digest in the copy only.**

## Decision

- A copy's `basis` is `viewBasis(summary)`: the 64-bit FNV-1a hash of the summary's basis, taken over its UTF-16 code units, written as 16 hexadecimal digits. Its length does not depend on the game.
- A copy is current while its `basis` is the digest of its summary's (`areViewsCurrent`). A change to what the summary's basis holds puts the copy out of date, as before. Since 2026-12-16 that takes in when a transfer was marked and the game's ledger ([ADR 0049](0049-settled-games-keep-a-summary.md)).
- The summary's own basis, and how a summary is found to be out of date, do not change.
- The digest tells one basis from another; it is not encryption. Someone who knows the record IDs in it can guess amounts and check a guess against it, the more easily the fewer transfers are marked. Record IDs are random and no copy states another player's, but the insurance seat and the host have fixed IDs, and a copy written before this did state the others'. That is accepted: it takes a deliberate attempt, and gives an amount with an ID, never a name.

## Consequences

- The field is still a string, so an older app reads the new copies, and no migration is needed.
- A copy written before this does not match, and is written again the next time the host's app brings the summaries up to date, by the mechanism of ADR 0055 and with the summary left as it is.
- A host's device not yet updated finds the new copies out of date and writes them the old way again, until it updates.
