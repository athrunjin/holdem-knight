# 0064. A split stops at 0, and the seats take the rest

- Status: Accepted
- Date: 2026-12-16

## Context

A difference split by win or loss moves nobody past 0 ([ADR 0013](0013-unbalanced-settlement.md)). Since [ADR 0035](0035-seats-join-a-split-only-when-asked.md) the insurance and rake seats stay out of a split unless switched on, and share without being asked only when no player is on the side being split. Neither record says what happens when there are players on that side, but their results together are smaller than the difference.

The code then took the whole difference off the players. With A winning 10, B losing 20, the rake at 100 and the rake's switch off, the 90 too much all came off A, who ended at −80: a winner who has to pay. On the other side a loser could end up being paid.

## Options considered

- Refuse the split and have the organizer choose another handling: the page has to say why, and a game already set to split can come to this by a later change to its ledger or a switch.
- Leave what the players cannot take unhandled: the results no longer add up to 0.
- Have the seats share in proportion with the players as soon as the players cannot take it all: no one is moved past 0, but a winner of 90 facing a difference of 90 ends at 0, while a winner of 89 beside a rake of 100 keeps about 47.
- **Take the players to 0 first, and leave the rest to the seats.**

## Decision

- A split is shared in proportion to their results by those asked: the players on the side being split, and each seat there that is switched on. Each gives up at most their whole result.
- What is left, once all of them are at 0, is shared in proportion by the seats on that side that are switched off.
- That always covers the difference, which is the larger side less the smaller one and so never more than the larger side. No one is moved past 0, the seats among them, and the results add up to exactly 0.
- ADR 0035's rule for a side with no player on it is the same rule with nothing to take from the players first.

## Consequences

- A seat that is switched off can still take part of a difference, but only what the players cannot.
- The settlement page shows such a seat as it shows one with no player on its side: its share, with the switch locked. So the organizer cannot switch it on there to have it share from the start, nor switch it on again after switching it off. The host's card stays where a split takes all a seat on it had, so the share and the switch still show. An organizer who wants the winners to keep their results can take on the difference instead.
- Where the insurance result goes to a player, the part its seat takes is that player's.
- `SUMMARY_VERSION` is 3, so every summary is made again the next time the host's app brings them up to date, and the players' copies with them. This rule changes the figures only of a game whose split moved someone past 0. A transfer of such a game whose amount changes is no longer marked as made.
- A host's device not yet updated finds the new summaries out of date and writes them, and the copies, by the old rule again, until it updates, as with any change of `SUMMARY_VERSION` ([ADR 0049](0049-settled-games-keep-a-summary.md)).
