# 0056. A record is assigned to an account by the account's code, and linked once the account confirms

- Status: Accepted
- Date: 2026-11-29

## Context

A host records players who have no account, often for months. Once such a player has an account, their history in the host's books should become theirs to read ([ADR 0055](0055-a-copy-of-each-game-for-each-player.md)), and no one else's. [ADR 0042](0042-linked-players-and-claiming-records.md) had a record taken up three ways: by an invitation shown as a QR code or a link, or by the player asking to join with the space's join code.

On 2026-11-29 the organizer replaced those. A record reaches an account only by its host assigning it, by the account's code (`profiles.code`, 8 characters, never changed, shown and copyable in the account's settings). The account then confirms, and only then is the record linked. Either side can end it. There is no invitation, link, QR code or join code.

The site has real users, and an account's books are written to the device first ([ADR 0054](0054-account-books-written-to-the-device-first.md)).

## Options considered

For what is stored:

- A table of pending requests only, with a new `players.linked_at` column for a confirmed link: one source of truth for a link, but deleting an account would leave `linked_at` without `linked_user_id`, and a check tying the two would block the `on delete set null` that clears the link.
- **One table of current assignments, pending or confirmed**, whose confirmed rows are mirrored in `players.linked_user_id` by the function that confirms them.

For where the app reaches them:

- A member of the `Repository` interface, which a guest's books stub.
- **A module of its own beside the session** (`apps/web/src/data/assignments.ts`), as agreeing to the terms and renaming the account are.

## Decision

- **Assigning.** The host assigns one of their records to an account by its code. The request waits until the account confirms it; only then is `players.linked_user_id` set, which is what opens the record's copies to the account (ADR 0055). Before that the account reads its request and nothing else of the space.
- **Ending.** The host withdraws a request or cancels an assignment; the account declines a request or leaves a record. Each ends with no request and no link. The history stays with the host, and the host may assign the record again, to the same account or another. A code is never changed on an assignment: changing account means ending it and assigning again.
- **What the host's pages show.** A record with no account shows the way to assign it under its name; a request waiting for the account shows as a row at the top of the record's page, with its withdraw. An assigned record, which is how a record usually stands, shows nothing more on its page: the host reads the account, its code and since when, and ends the assignment, on the record's edit page.
- **One to one.** A record has at most one account at a time, and an account at most one record in a space, pending or confirmed alike. The host's own record ([ADR 0051](0051-the-hosts-own-record.md)) is never assigned, and an account is never assigned a record in a space it is a member of.
- **The tables.** `record_assignments` holds one row for each current assignment, unique on the record and on the account within a space. A confirmed row is mirrored in `players.linked_user_id` in the same call. `record_assignment_log` keeps every assign, confirm, decline, withdraw, cancel and leave: who did it, when, which record and which account. The account is kept by its ID with no foreign key, so the log outlives the account; it goes with its space. The owner of the space and the account a row is addressed to read that row; no account writes either table or reads the log, which only the dashboard and the service role read.
- **The functions** hold every rule, each run with the rights of its owner after it checks who calls it, and none open to a visitor. `account_by_code`, `assign_record`, `withdraw_assignment`, `cancel_assignment` and `space_assignments` are the owner's; `confirm_assignment`, `decline_assignment`, `leave_record` and `my_assignments` are the account's. Every change after assigning names the assignment by its ID, on the host's side as on the account's, so a page left open over a reassignment from another device ends nothing but what it showed: anything else answers `changed` (the host) or `gone` (the account).
- **What a host wrote cannot fail an account's list.** The database does not check a record's document, so `my_assignments` reads it defensively: a record's number only where it is a whole number of up to 9 digits, names cut to the 30 characters a name may have (an account's and a record's alike), and a summary's day only where it is written as one. No function raises because of what is in the books.
- **A space being deleted** (`organizers.deleted_at` set) takes no new assignment (`closed`). Its requests are left out of `my_assignments` and cannot be confirmed (`gone`); records already confirmed there are still listed and can be left. Each one that changes state first locks its space with `for no key update`. That keeps two calls in one space from interleaving, and does not hold back the host's sync, whose writes to players only need a key share on the space. What may come of a call comes back as text, which the app maps; only a call no one should make raises.
- **A code is read** without spaces or dashes and in upper case, by the database as by the app, so a code read out in two halves or pasted with a space is the same code. The app sends nothing that is not then 8 characters, A–F or digits.
- **The lookup's exposure is accepted.** Any owner of a space may see the display name for a code, and nothing else: no ID, no e-mail. A code is 8 hexadecimal characters (2³² values), the lookup needs an exact match and a signed-in account, and finding one account by guessing takes about 4·10⁹ ÷ (number of accounts) calls. There is no throttle.
- **What the account reads before confirming**: the host by the name the space's owner shows now (`profiles.display_name`, which a rename changes, rather than `organizers.name`), the record's name and number, and how many settled games it played there, from the first day to the last. Nothing else of the space.
- **Assignments are online only and outside the `Repository`.** They are no part of the books: not on the device, not in a backup, with no guest form. A guest's books have no assignments, and a page shows nothing of one it cannot read. Assigning runs as a step that has to reach the account (ADR 0054): what waits on the device is sent and the books read again first, so a record made on the device is on the server when it is assigned. Nothing is added to the repository contract.
- **This supersedes in full ADR 0042's "taking up a record"**: the three ways, the invitations, and its unlinking and leaving. `organizers.join_code` stays, unused. The comment on `players.linked_user_id` ("once it is taken up") stays as it is, as an applied migration is not edited.

## Consequences

- **Accepted and not built:**
  - Deleting an account, a record or a space ends an assignment through a cascade, with no row in the log.
  - "Confirmed if and only if linked" is kept by the functions, which change both in one call; no constraint ties `record_assignments` to `players.linked_user_id`.
  - Every change locks its space, then rows of `record_assignments` and `players`. A deadlock is possible only against a record or an account being deleted at that moment, which takes those rows first; the app deletes neither while assignments are in use, and a deadlock fails one call, which changes nothing.
  - Any account whose code a host has can be sent requests. There is no throttle and no way for an account to block a host; it declines.

- The host's sync cannot change a link: it writes a record's document only, and no account has a right on `linked_user_id`. A restore adds records without one.
- Deleting an account removes its assignments and clears its links; the log keeps its rows. Deleting a space removes all of it.
- After confirming, a player reads nothing more in the app until the pages of a player's own results arrive, so this ships with them.
- A database without the migration answers the app with a missing function: the pages then show nothing of an assignment, and the books open as before.
