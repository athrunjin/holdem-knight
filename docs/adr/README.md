# Architecture decision records (ADRs)

Records decisions that affect the project's long-term structure: the context at the time, the options considered, the final choice and its costs.
Once recorded, a decision isn't edited. If it changes later, write a new record and mark the old one "Superseded by XXXX".
What is only a detail, such as a name or a part not built yet, gets a dated note beside it.

| Number                                  | Title                                                                                   | Status   |
| --------------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| [0001](0001-pwa-first.md)               | App form: PWA first, packaged with Capacitor later                                      | Accepted |
| [0002](0002-frontend-stack.md)          | Front-end stack: React + Vite + TanStack Router + Tailwind                              | Accepted |
| [0003](0003-backend-supabase.md)        | Back end: Supabase, designed for multi-region deployment                                | Accepted |
| [0004](0004-money-as-integer-cents.md)  | All money is integer cents                                                              | Accepted |
| [0005](0005-guest-and-account-modes.md) | Guest and account modes, with storage behind a repository interface                     | Accepted |
| [0006](0006-monorepo-and-tooling.md)    | pnpm monorepo and engineering tools                                                     | Accepted |
| [0007](0007-domain-model-and-repository.md) | Domain model and repository interface in core, Dexie implementation in apps/web     | Accepted |
| [0008](0008-pinyin-initials.md)         | Generate pinyin initials in the app layer with pinyin-pro                               | Accepted |
| [0009](0009-backup-format.md)           | Versioned JSON backups, and restore only adds records                                   | Accepted |
| [0010](0010-buy-in-hands.md)            | Buying in by hands: games fix chips per hand, and the ledger keeps recording chips      | Accepted |
| [0011](0011-chip-blinds-and-live-stacks.md) | Blinds in chips, and live stacks as ledger events | Accepted |
| [0012](0012-settlement-collector.md) | Save the settlement collector on the game | Superseded in part by 0029 |
| [0013](0013-unbalanced-settlement.md) | Allow settling unbalanced books | Accepted |
| [0014](0014-insurance-seat.md) | Insurance as a seat in the game | Superseded in part by 0015 |
| [0015](0015-insurance-moves-only-the-seat.md) | Insurance moves only the seat, once its card is dealt | Superseded in part by 0017 |
| [0016](0016-insurance-hands.md) | An insurance hand as a draft, written to the ledger when finished | Superseded in part by 0017 |
| [0017](0017-finished-hand-sets-stacks.md) | A finished hand sets the stacks it knows | Superseded in part by 0018 and 0048 |
| [0018](0018-short-premium-buy-in.md) | A premium a player cannot pay buys whole hands, once confirmed | Accepted |
| [0019](0019-entered-stack-updates-table.md) | An all-in player's entered chips update the table at once | Superseded by #I-087 |
| [0020](0020-holdem-knight-naming.md)        | The product is named Hold’em Knight                       | Accepted; the home screen name superseded by 0021 |
| [0021](0021-brand-identity.md)              | Visual identity: the K◇K diamond knight helmet            | Accepted |
| [0022](0022-table-fee-and-wages.md)         | Table fees and wages as cash charges at settlement        | Superseded in part by 0023 and 0025 |
| [0023](0023-seat-time-follows-game-clock.md) | Time at the table counts only while the game clock runs | Accepted |
| [0024](0024-itemized-charges-and-waivers.md) | Itemized wages by rate, and waiving a charge at settlement | Superseded in part by 0025 |
| [0025](0025-wage-segments-and-billing-units.md) | Wage segments, billing units and rounding up | Superseded in part by 0027 |
| [0026](0026-insurance-cover-limits-and-odds-tables.md) | Insurance cover limits, and odds tables kept apart from the rule's settings | Accepted |
| [0027](0027-wage-units-rounding-and-game-time-zone.md) | Wage units at the longer rate, rounding modes, and the game's time zone | Accepted |
| [0028](0028-organizer-seat.md) | The organizer plays under a seat of their own | Superseded in part by 0051 |
| [0029](0029-default-transfer-plan.md) | The transfer plan a game starts with, and changing it after settlement | Accepted |
| [0030](0030-transfers-marked-as-made.md) | Marking transfers as made | Accepted |
| [0031](0031-game-stages.md) | The stages of a game: open, settling, pending and complete | Accepted |
| [0032](0032-insurance-covers-priced-by-payout.md) | Insurance covers priced by what they pay, and a rule that keeps its odds table | Superseded in part by 0037 |
| [0033](0033-tie-cards-sold-as-their-own-cover.md) | Tie cards sold as a cover of their own | Accepted |
| [0034](0034-rake-as-a-seat-with-no-buy-in.md) | Rake as a seat with no Buy-in | Superseded in part by 0036 |
| [0035](0035-seats-join-a-split-only-when-asked.md) | Seats join a split only when asked | Superseded in part by 0064 |
| [0036](0036-rake-rules-and-pot-records.md) | Rake rules with a cap and rounding, and the pot kept with each rake | Superseded in part by 0039 |
| [0037](0037-insurance-prices-rounded-to-the-smallest-chip.md) | Insurance prices rounded to the smallest chip | Superseded in part by 0065 |
| [0038](0038-game-configs-follow-saved-configs.md) | Game configs follow the saved configs they are made of | Accepted |
| [0039](0039-rake-configs-keep-amounts-in-blinds.md) | Rake configs keep their amounts in blinds | Accepted |
| [0040](0040-accounts-host-spaces-and-player-records.md) | Accounts, host spaces and player records are three things | Accepted |
| [0041](0041-sign-in-by-email-and-password-with-codes.md) | Sign-in by email and password, confirmed with codes | Superseded in part by 0052 |
| [0042](0042-linked-players-and-claiming-records.md) | Linked players read their own results and what a game was played under, and claim their records by invitation | Superseded in part by 0051, 0055 and 0056 |
| [0043](0043-namesakes-in-a-space.md) | Players may share a name, told apart in a game and by number | Accepted |
| [0044](0044-books-in-postgres-as-documents.md) | The books in Postgres as the app's documents, with their security tested in process | Accepted |
| [0045](0045-one-contract-for-both-repositories.md) | One contract for the device's repository and the account's | Accepted |
| [0046](0046-the-books-in-use-follow-who-is-signed-in.md) | The books in use follow who is signed in | Narrowed by 0054 |
| [0047](0047-interface-text-in-typed-catalogs.md) | Interface text in typed catalogs, one a language | Accepted |
| [0048](0048-undoing-an-insurance-hand-keeps-later-stacks.md) | Undoing an insurance hand keeps the stacks changed since | Accepted |
| [0049](0049-settled-games-keep-a-summary.md) | A settled game keeps a summary of its results, for reports | Accepted |
| [0050](0050-a-visual-guide-and-a-visual-review.md) | A visual guide, and a visual review before hand-over | Accepted |
| [0051](0051-the-hosts-own-record.md) | The host has a record of their own, under the organizer seat's ID | Accepted |
| [0052](0052-sign-in-with-google-and-a-first-entry-agreement.md) | Sign-in with Google, and agreeing to the terms on first entry | Accepted |
| [0053](0053-guest-records-brought-into-an-account.md) | A guest's records are brought into an account as a copy, when the person asks | Accepted |
| [0054](0054-account-books-written-to-the-device-first.md) | An account's books are written to the device first and sent after | Accepted |
| [0055](0055-a-copy-of-each-game-for-each-player.md) | A settled game keeps a copy for each player in it, read by the account linked to the record | Superseded in part by 0057 and 0063 |
| [0056](0056-a-record-assigned-to-an-account-by-its-code.md) | A record is assigned to an account by the account's code, and linked once the account confirms | Accepted |
| [0057](0057-a-players-copy-carries-their-card.md) | A player's copy of a game carries their card from the settlement page | Accepted |
| [0058](0058-a-players-games-from-other-hosts-are-read-online.md) | A player's games from other hosts are read online, outside the books | Accepted |
| [0059](0059-versions-by-release-date-and-notes-in-the-catalogs.md) | Versions by release date, and release notes in the catalogs shown once per version | Accepted |
| [0060](0060-a-deleted-game-is-a-status-kept-and-not-shown.md) | A deleted game is a status of its document, kept and not shown | Corrected in part by 0061 |
| [0061](0061-records-from-a-newer-version-are-set-aside.md) | Records from a newer version are set aside: reads are tolerant, writes are strict | Accepted |
| [0062](0062-a-players-pause-is-the-clock-paused-for-one-player.md) | A player's pause is the game clock paused for that one player | Accepted |
| [0063](0063-a-players-copy-keeps-a-digest-of-its-basis.md) | A player's copy keeps a digest of its summary's basis | Accepted |
| [0064](0064-a-split-stops-at-zero-and-the-seats-take-the-rest.md) | A split stops at 0, and the seats take the rest | Accepted |
| [0065](0065-no-insurance-payout-a-smallest-chip-over-its-ceiling.md) | No insurance payout a smallest chip over its ceiling | Accepted |
| [0066](0066-a-hands-records-have-ids-worked-out-from-the-hand.md) | A hand's records have IDs worked out from the hand | Accepted |
| [0067](0067-the-code-under-agpl-3-only-without-the-brand.md) | The code under AGPL-3.0-only, without the brand | Accepted |

## Template

```markdown
# NNNN. Title

- Status: Proposed / Accepted / Superseded by NNNN
- Date: YYYY-MM-DD

## Context

## Options considered

## Decision

## Consequences
```
