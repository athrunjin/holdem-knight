# 0066. A hand's records have IDs worked out from the hand

- Status: Accepted
- Date: 2026-12-17

## Context

Finishing an insurance hand writes its purchases, their results and the buy-ins and chips that go with them to the ledger in one write ([ADR 0016](0016-insurance-hands.md)). It first looks for a record of that hand in the ledger, so asking again on the same device writes nothing. Each record had a random ID.

An account's books are written to the device first and sent after ([ADR 0054](0054-account-books-written-to-the-device-first.md)), and the open hand is a record both of an account's devices hold. A hand finished on one device with no network, and then on another that had not seen the first one's records, was written by both: the check found nothing on either. The account keeps a ledger record by its ID and took both sets, so the premium and the payout counted twice. A phone that runs flat mid-hand and a second one taking over is enough.

## Options considered

- Leave it to D.1, which merges what two devices changed: the account's money is wrong until then, for a case that needs no more than a flat battery.
- Have the reading of a ledger count a hand once, whatever it holds: every derivation in `core` would need the rule, and the doubled records would stay in the books.
- Refuse to finish a hand while there are changes not sent: a stop in the middle of a hand, at the table, for something that seldom happens.
- **Give each record an ID worked out from the hand and from what the record is for**: the account already leaves a record it has as it is, so the second set is the first one again. Nothing is asked of the organizer and nothing is read differently.

## Decision

- The records a finished hand writes have the ID `<hand ID>:<part>`, where the part says what the record is for:

  | Record | Part |
  |---|---|
  | The seat brought back to the table | `reseat` |
  | A Buy-in of the seat's given back | `given:<the Buy-in's ID>` |
  | Hands the seat buys to pay | `seat-buy` |
  | A Buy-in a player needs for a premium | `buy-in:<player ID>` |
  | A player's or the seat's chips after the hand | `stack:<player ID>` |
  | A purchase | `premium:<purchase ID>` |
  | Its result | `result:<purchase ID>` |

- Everything else about the write is as it was: one write, the same timestamps, `handId` on the records that had it, and the check for the hand before writing.
- Where the two devices finished the hand differently, the records that reached the account first stay, record by record. A device whose records were left out reads the account's at its next pull, as it does any record the account holds differently.
- Records written before this keep their random IDs. Nothing reads a meaning from an ID.

## Consequences

- A hand finished on two devices counts once in the account, and both devices come to read the same ledger.
- Two finishes that differ in who was synced can leave a record from each, such as one device's Buy-in for a player the other did not sync. Each record is still there once, and D.1 remains the place where two devices' work on one game is merged.
- A backup restored into a device that finished the same hand apart from it adds no second set either, as a restore also leaves the records it finds ([ADR 0009](0009-backup-and-restore.md)).
- Taking a hand back, settling a purchase bought from a count of outs and every other ledger write keep random IDs: asked twice on two devices, they are still written twice. A reversal counted once already ([ADR 0005](0005-append-only-ledger-and-repository.md)).
