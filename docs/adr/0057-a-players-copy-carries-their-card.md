# 0057. A player's copy of a game carries their card from the settlement page

- Status: Accepted
- Date: 2026-11-29

## Context

A settled game keeps a copy for each player in it, cut from the game's summary, which the account linked to the record reads ([ADR 0055](0055-a-copy-of-each-game-for-each-player.md)). The organizer wants the player's page of a game to show the player's own card from the settlement page (`PersonCard`): their Buy-in record with its times, how many Buy-ins, each wage line and the table fee, whether each was let off and what it came to, the insurance and its share of a split, and the total.

A copy could not draw that card. ADR 0055 cut it from the summary alone and kept nothing of the ledger, and a summary has the player's totals but not the lines they are made of. The card is built from the ledger's events (`BuyInRecord`), from each player's time at the table and charges (`chargeLines`, from `settleBooks`), and from the insurance seat's result and its share of a split (`settlement.tsx`). A player cannot read the ledger.

## Options considered

- **Count the summary as enough**, and show the player their totals only: the card the organizer asked for could not be drawn.
- **Let a linked account read the ledger of the games it played in**: the ledger holds every player's events, so the database would have to cut it event by event, which ADR 0042 and 0055 kept it from doing.
- **Cut the lines into the copy in the host's app**, where the copy is cut: from the same books the settlement page shows (`settleBooks`) and the same record (`gameRecord`), for that one player only, with a check that they add up to the summary's row.

## Decision

- **A copy also holds the lines of the player's card**, cut by `playerGameView` in `core` from the game's ledger and the clock its summary was made with, beside the summary:
  - `record`: their own entries of the game's record (`gameRecord`), oldest first, without whose they are: each buy-in, rebuy, Buy-in handed back, leave and return, stack typed in and insurance bought, with its chips and time. Their Buy-in record is made from it as from the ledger (`buyInRecordFrom`).
  - `chargeStatus`: their time at the table and their wage at each rate, as `chargeStatuses` works it out. Missing in a game with no table fee or wages.
  - `charges`: their table fee and wages at each rate, as `chargesFrom` lists them, the ones they were let off among them with what they would have come to. A wage let off at one rate and not another is two charges, one marked.
  - `insurance`, for the player who takes the insurance result only: the insurance seat's result before any split, and its share of a split, as the settlement page shows them.
- **These lines add up to the summary's row, or the copy is written without them**: the record's Buy-ins (buy-ins and rebuys, less the Buy-ins handed back) to the row's `boughtChips`, the charges not let off to its `wage` and `tableFee`, and the insurance's two figures to its `insurance`. The row stays the summary's own, so a player's copy and the host's reports still never differ.
  - This is per copy. A player whose lines do not add up gets their copy all the same, with everything a copy held under ADR 0055 and none of `record`, `chargeStatus`, `charges` or `insurance`, marked `linesLeftOut`. The other copies of the game are written whole, and the game's copies are replaced as they always are, so their transfers and basis stay the summary's.
  - A marked copy is current for its summary, so it is not tried again until the summary is written again. A player's page shows such a copy as their card without its lines.
  - The lines do not add up where the books are worked out otherwise than the summary was. Known causes: a game settled without its time or time zone, whose clock (`chargeClock`) falls back to the device's now or zone, so a player still at the table, or a rate by the time of day, comes to another amount than when the summary was made; and a ledger whose record does not add up to the chips bought (see below). Where the app makes a summary, it cuts its copies by the same clock.
- **What ADR 0055 kept out of a copy stays out**, but for these: the ledger is in it, cut to the player's own entries, and the player who takes the insurance reads the seat's result before the split, which is theirs. Nothing of another player is in any of them, not an entry, an ID or a charge, and no rate or total of the table but what the terms already state. Rake entries are the host's, and a copy cannot hold one.
- **Accepted: the insurance owner reads an aggregate of the split side.** With `insuranceInSplit` on, the seat's share of a split is its part of the difference by win or loss, so the owner's `beforeSplit` and `share` together tell them roughly the sum of the results on the side being split, an aggregate of other players ADR 0055 kept out. It goes to the owner only, since their card on the settlement page shows both figures, and to no other player.
- **A copy written before these is out of date**, as one cut from another summary is: one with no `record` or no `charges`, and not marked `linesLeftOut`, is written again the next time the host's books bring the summaries up to date, with the summary left as it is. Every copy written now has both, empty where the player has none, or the mark, so it is written once. Settled games from before this get the lines that way, as the first copies came (ADR 0055). Games are brought up to date one after another, and two pages that do it at once share the work.
- Everything is inside the copy's data, which both repositories keep whole, so no migration.

## Consequences

- ADR 0055's consequence that a copy has no hands no longer holds for settled games: the record is in the copy, and the Buy-ins are counted from it. Open games still keep no summary and no copy.
- Until its host's app next brings the summaries up to date, a copy of a game settled before this has no record, charges or insurance lines, and a player's page shows what it can of the summary's row. Hosts' books do that each time a page with reports opens.
- Bringing copies up to date reads the ledger of each game whose copies are out of date, once and one game at a time, where before it read only those whose summaries were. The first time after this change, that is every settled game of the host's books.
- A copy is now as large as a player's ledger entries in a game, a few dozen at most.
- `gameRecord` leaves out a reversal of an event already reversed, which two devices offline can both write ([ADR 0054](0054-account-books-written-to-the-device-first.md)), as the ledger counts it once. It still makes no entry for a change that reverses a player's buys and buys more than it reversed at once, and keeps one buy of a player where a change has two. The app writes neither for a player, so the record's Buy-ins add up to the chips the player bought. Should it ever write one, that player's copy is written without its lines, by the check above.

## Addition, 2026-11-29: the table's Buy-in and chip difference

The organizer decided that a player's page of a game follows the host's settlement page: its header, the rules behind the settings icon, the host line and the three boxes over the player's own card. Two of the boxes show figures of the whole table, which ADR 0055 and the decision above kept out of a copy, and the organizer accepted that a player reads them, because the page follows the settlement page.

- **A copy also holds two figures of the table**, worked out by `playerGameView` from the same books as the settlement page's boxes (`settleBooks`):
  - `tableBoughtChips`: the chips everyone at the table bought, as `SettlementSummary` counts them: the seats of people, the host's own record among them, and not the insurance or rake seat.
  - `differenceChips`: the chip difference before it was handled, chips cashed out less chips bought over every seat of the books (`chipDifference`), as `BalanceTile` shows it: positive where more chips came off the table than were bought.
- They are figures of the table, not lines of the player's row, so a copy marked `linesLeftOut` holds them too.
- **A copy without them is out of date** and is written again, by the same mechanism as one without `record`: `areViewsCurrent` asks for both on every copy, marked or not. The reader's schema takes copies with and without them, and a page shows 「—」 in a box whose figure the copy does not have, working nothing out from other fields. No migration.
- Still kept out: any other player's row, name or entries, the rake, and the host's income. The rake seat counts in the chip difference, as it does on the settlement page, and is not named.
