# 0055. A settled game keeps a copy for each player in it, read by the account linked to the record

- Status: Superseded in part by [0057](0057-a-players-copy-carries-their-card.md) and [0063](0063-a-players-copy-keeps-a-digest-of-its-basis.md)
- Date: 2026-11-29

## Context

M6 step 3 lets a player with an account read their own results in a host's games. [ADR 0042](0042-linked-players-and-claiming-records.md) decided what they may read, and that it is served as copies the host's app writes, held row by row by row-level security, with nothing worked out on the server. It had a copy for the game and one for each player, written when a game is settled and again when its results are revised.

Since then a settled game keeps a summary of its results ([ADR 0049](0049-settled-games-keep-a-summary.md)), which the host's reports read and which is written whenever the settled game changes. An account's books are written to the device first and sent after ([ADR 0054](0054-account-books-written-to-the-device-first.md)), and the site has real users.

ADR 0042 also had records taken up by an invitation shown as a QR code or a link, or by a player asking to join with a space's join code. On 2026-11-29 the organizer replaced those: the host assigns a record to an account by the account's code (`profiles.code`), the account confirms, and either side can cancel. No invitation, link, QR code or join code.

## Options considered

For where a copy comes from:

- From the ledger, when the game is settled, as ADR 0042 had it: a second reading of the books beside the summary, which could say something else.
- **Cut from the game's summary**: every figure is the summary's own, so a player's copy and the host's reports never differ, and a copy is out of date exactly when its summary is.

For what is kept:

- A copy for the game and one for each player: the game's terms would be read by every linked player of the game, and kept in step with each player's copy.
- **One copy for each player, which carries the game's terms**: one row a player and game, and one rule for who reads it.

For when copies are written:

- Also when a player is renamed, since a copy names the other side of each transfer: every rename would rewrite every copy that names the player.
- **Whenever the summary is written, and only then.**

## Decision

- **A copy for each player in a settled game** (`PlayerGameView`, cut by `playerGameView` in `core`) holds:
  - the game, the space and the record it is for, the basis of the summary it was cut from, and the name the host's books give the record;
  - their own row of the summary as it stands there: chips bought and cashed out, the chip result, their share of a split, their own insurance, wages, the table fee and the total, and the charges they were let off;
  - the transfers they are part of: which way, how much, whether made or set down as a bad debt and when, and the other side, by its role (the host, the player who collects, another player, the insurance seat) and by the name the host's books give it when the copy is written;
  - what the game was played under: its day, start, settlement and time played, its time zone, the currency, ratio, blinds and Buy-in, how the transfers go, and the terms of each option that was on, as the game's settings state them: insurance (without the host's saved odds table), the table fee, wages, rake, and whether insurance and rake take a share of a split;
  - whether the books balanced: the chip difference before it was handled, and how it was handled.
- **No field of a copy states** another player's row, ID or name (but the name on the other side of their own transfers), more of the other players than how many there were, what the game brought the host (`income`), the rake taken, the insurance seat's result, the difference the host took on, who took the insurance, or the ledger.
- **What a player's own transfers and the balance line still give away**, which is accepted: a transfer a player is part of is theirs to read, with its amount and the other side's name ([ADR 0042](0042-linked-players-and-claiming-records.md)), and a player who collects handles that cash.
  - A player who collects reads one transfer for every other party with a result, each at that party's whole result. That includes every other player, by name. It includes the organizer seat, whose amount is the host's own play, what the game brought the host and any difference the host took on, all as one sum. And it includes the insurance seat, where it stays on its own row, at its whole result.
  - In the plan with the fewest transfers, a player paid by or paying the organizer seat or the insurance seat reads part or all of that seat's result as the amount of their transfer.
  - The difference, read with the handling `organizer`, is what the host took on, to the cent, for every player in the game.
- The host's own record gets no copy: the host reads their own books. Nor does a player the books have no record of, as no account can be linked to one, and the account would turn its copy down.
- **The host's app writes the copies**, as it writes summaries: with the summary of a settled game, all of a game's copies replaced at once, and removed with the summary. A copy that could not be written loses nothing: the next time the summaries are brought up to date, a game whose copies are missing, too many or too few, or cut from another summary has them written again from its summary. Settled games from before this decision get theirs that way, the first time their host's books are read.
- A renamed player changes no copy by itself. The name on the other side of a transfer, and the player's own, stay as they were when the copies were last written, until the game's summary is written again.
- Names in a copy are those of the game's settlement page, with the suffix that tells namesakes apart ([ADR 0043](0043-namesakes-in-a-space.md)), worked out by `copyNames` in `core`. Until 2026-12-17 they were the plain names.
- **Copies are best-effort on the way up.** A copy the account turns down is let go from what the device sends, with the device's own copy of that game unless a later change still waits to send it, and the next change is sent; it is not shown as a refusal. A pull that cannot read the copies still brings the rest of the books, and leaves the device's copies as they are. A copy is worked out from records that are sent, so letting one go loses nothing the summaries cannot make again, while a refused copy left in place would hold back the buy-ins and settlements behind it (ADR 0054), and a table not yet on the account's database would keep the books from opening at all.
- Copies are derived, so **no backup holds them**. Both repositories keep them, so the contract holds for both and guest books brought into an account carry on ([ADR 0045](0045-one-contract-for-both-repositories.md)). On the device a game's copies are one record under the game's ID, sent and read back like any other ([ADR 0054](0054-account-books-written-to-the-device-first.md)); in the account they are one row a player, `player_game_views`, keyed by space, game and record, which goes with its game and with its record.
- **The right to read follows the record**: an account reads the copies of a record whose `linked_user_id` is its own, and nothing else of the space. The owner of the space keeps all of its copies. No one else reads any. A linked account changes nothing.
- **How a record reaches an account** is no longer an invitation, a link, a QR code or a join code: the host assigns a record to an account by the account's code, and the record is linked once the account confirms; either side can cancel. That is built in the next pull request, and only it sets `linked_user_id`.

## Consequences

- Nothing in the app reads the copies yet. The pages of a player's own results read them in a later pull request.
- A player reads a game as soon as their record is linked, and no more once it is unlinked, since the right follows the record and not the copies.
- A copy can name a player by a name the host has changed since, until the game's summary is written again: when a transfer is marked or the plan changes, or the results are settled again.
- ADR 0042 also listed the hands a player bought, and their own ledger events while a game is open. A copy has neither yet: the summary gives no count of hands that could be trusted without the ledger, and open games keep no summary.
- The app writes copies only of records the books have, so a copy is refused only where the host's books and the account's differ, or the account cannot take copies yet. Such a copy is made again, and sent again, every time the summaries are brought up to date, until the account takes it.
