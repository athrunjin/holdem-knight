# 0063. A player's copy keeps a digest of its summary's basis

- Status: Accepted
- Date: 2026-12-16

## Context

A player's copy of a settled game kept the basis of the summary it was cut from, so the host's app could tell a copy that is out of date ([ADR 0055](0055-a-copy-of-each-game-for-each-player.md)). A summary's basis ([ADR 0049](0049-settled-games-keep-a-summary.md)) names who collects and lists every transfer marked as made or as a bad debt, as `from>to:amount`. In every player's copy that did two things:

- It grew by 55 to 80 characters with each transfer marked. The reading side leaves out a copy with any text over 200 characters (`COPY_LIMITS`), so after three or four marks every copy of the game was left out, and the game went missing from the results of every player linked to it, with nothing said.
- It gave each player the record IDs and amounts of transfers they are no part of, which ADR 0055 itself keeps out of a copy.

## Options considered

- Raise the limit, or leave the basis out of it, on the reading side: the game comes back, and the other players' transfers stay in the copy.
- A digest as the basis of the summary too: one form for both, but every summary is made again, and only the host reads a summary.
- **A digest in the copy only.**

## Decision

- A copy's `basis` is `viewBasis(summary)`: the 64-bit FNV-1a hash of the summary's basis, written as 16 hexadecimal digits. Its length does not depend on the game.
- A copy is current while its `basis` is the digest of its summary's (`areViewsCurrent`). It is out of date exactly when its summary is, as before.
- The summary's own basis, and how a summary is found to be out of date, do not change.
- The digest tells one basis from another; it is not encryption. A transfer in it can be confirmed only by someone who already knows the IDs on both sides and guesses the amount. Record IDs are random, so in practice that is only a transfer between two seats with fixed IDs, the insurance seat and the host. That is accepted.

## Consequences

- The field is still a string, so an older app reads the new copies, and no migration is needed.
- A copy written before this does not match, and is written again the next time the host's app brings the summaries up to date, by the mechanism of ADR 0055 and with the summary left as it is.
- A host's device not yet updated finds the new copies out of date and writes them the old way again, until it updates.
