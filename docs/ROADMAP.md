# Roadmap

Each milestone maps to a GitHub Milestone, and each feature in it maps to an issue.

## M0 Project start (done)

- [x] Choose the tech stack (see [ADRs 0001–0006](adr/))
- [x] pnpm monorepo: `apps/web` + `packages/core`
- [x] Engineering standards: TypeScript strict mode, Biome, Vitest + fast-check
- [x] Money utilities (integer cents) with tests
- [x] PWA shell: bottom/side navigation, installable, offline cache, new-version prompt
- [x] GitHub Actions: lint, type check, tests, build
- [x] Deploy to Cloudflare Pages, with a preview link for every PR

## M1 Core ledger (MVP: usable at a real game)

Built and in use. An end-to-end test of the main flow (issue #8) is still to come.

- Game setup: blinds, chip-to-cash ratio, currency, in one 基础设置 card with configs of its own
- Game configs that follow the saved configs of their sections, which can be updated in place ([ADR 0038](adr/0038-game-configs-follow-saved-configs.md))
- Player list (stored locally in guest mode): add, search (name / pinyin initials)
- Ledger: buy-ins, rebuys and cash-outs in an append-only ledger, with undo
- Buying in by hands: one buy-in = xx big blinds, one row per seated player, quick hand adjustments
- Settlement: balance check (all wins and losses + rake + insurance = 0), results first, direct transfers (at most one fewer than the players) or a collector plan, leave-all, and options for settling a chip difference
- Settlement results as an image, for sharing to a group chat
- Data export / import (JSON) as a backup

## M2 Timing, wages and table fees

- [x] Each player's time at the table (including leaving and coming back)
- [x] Wage rules: hourly rate by the minute, with a time-of-day or after-some-hours rate
- [x] Table fee: once per player after a minimum time
- [x] Shown apart at settlement and given to the host
- [x] Call Time: a countdown from the tools page and from a game, which floats over the other pages
- [x] Waive a single charge, until the game is settled ([ADR 0024](adr/0024-itemized-charges-and-waivers.md))
- Change the amount of a single charge, and choose who receives them

## M3 Insurance calculator (done)

- [x] Insurance chosen per game, with saved rules and last-used settings
- [x] Configurable odds table (by number of outs) and limits
- [x] Multiway pots: side pots, outs for each opponent, equity
- [x] Payout and break-even calculations
- [x] Insurance as a seat in the game ledger, with its result assigned at settlement
- [x] A standalone calculator on the tools page
- [x] A guided hand from the players to the river, which resumes if the page is left
- [x] A summary of each finished hand, which updates the table
- [x] A hand entered on the page: the pot, the players with their chips from the table, and the insurance shown at once
- [x] Covers priced by what they pay, with no payout above the pot ([ADR 0032](adr/0032-insurance-covers-priced-by-payout.md)), but for rounding to the smallest chip below
- [x] Tie cards sold as a cover of their own, up to what a tie can cost ([ADR 0033](adr/0033-tie-cards-sold-as-their-own-cover.md))
- [x] Outs given up or sold as two covers, managed card by card
- [x] One card picker for the whole hand, kept as it is tapped, and the card dealt recorded in both ways of working
- [x] Odds tables made, renamed, edited and deleted from the calculator and from a game's settings
- [x] Premiums and payouts rounded to the smallest chip, by default the nearest small blind; the tools take it in chips ([ADR 0037](adr/0037-insurance-prices-rounded-to-the-smallest-chip.md))

A preflop all-in is not covered yet, see #I-019 in the [improvement log](IMPROVEMENTS.md).

## M4 Rake

- [x] A rake seat on the organizer's card, with a dialog that works out a pot's rake and adds it, and undo ([ADR 0034](adr/0034-rake-as-a-seat-with-no-buy-in.md)). The rule was fixed at 10% of the pot until the next item
- [x] Rake rules: a percentage with decimals, a cap in chips or big blinds, and rounding to the smallest chip, saved and carried over like the other options ([ADR 0036](adr/0036-rake-rules-and-pot-records.md)). No flop no drop was left out
- [x] Each rake recorded with its time and pot, listed in the dialog; 抽水计算 on the tools page
- [x] 抽水计算 shows and changes the rule: in a game, asked about before it applies; in the tools, in chips alone. Its record lists each rake's input, pot, change and running total
- Insurance quotes after rake: a switch kept, off, to be decided

## M5 Player reports

- [x] By period, on a player's page and on 我的: games played, wins and losses game by game, and how they pay ([ADR 0049](adr/0049-settled-games-keep-a-summary.md))
- Total time and profit per hour
- Export as image / CSV

## M6 Accounts and cloud

In four steps, each usable on its own:

1. Accounts (the tables and their row-level security are in `packages/db`, [ADR 0044](adr/0044-books-in-postgres-as-documents.md); the repository on Supabase passes the same tests as the device's, [ADR 0045](adr/0045-one-contract-for-both-repositories.md)): sign-in by email and password with codes ([ADR 0041](adr/0041-sign-in-by-email-and-password-with-codes.md)), one host space per account ([ADR 0040](adr/0040-accounts-host-spaces-and-player-records.md)), and the books of the account's space in use once it signs in ([ADR 0046](adr/0046-the-books-in-use-follow-who-is-signed-in.md)). Online now, for a small group of acquaintances ([ADR 0052](adr/0052-sign-in-with-google-and-a-first-entry-agreement.md)): sign-in with Google, email and password for the two test accounts made in the dashboard, and a first-entry step in which an account that has not agreed to the terms confirms its name and agrees before its books open. Still waiting: the sending domain, and with it email sign-up and the password reset (closed online by `VITE_EMAIL_SIGN_UP=off`); and the Turnstile check. The texts of the terms and the privacy policy are in the app since 2026-11-27. Guest records on the device are brought into the account as a copy from 我的 ([ADR 0053](adr/0053-guest-records-brought-into-an-account.md))
2. Sync. Done, as its data layer: an account's books written to the device first and sent when online ([ADR 0054](adr/0054-account-books-written-to-the-device-first.md)), a copy of each space on the device that pages read and write, the changes sent in order and safe to send again, the copy read again from the account when the books open and when the app comes back to the front, and books opened once on a device opening there with no network. What is still to send, and when the account was last read, show in the settings, and an alert says when the account turned a record down. Records from a newer version are set aside and the rest read ([ADR 0061](adr/0061-records-from-a-newer-version-are-set-aside.md)). Still to do: last-changed times and deletion marks on records that change, a restore that takes the newer of two, and several devices kept in step as they change, live (for now the last one sent wins)
3. Linked players ([ADR 0042](adr/0042-linked-players-and-claiming-records.md), [ADR 0055](adr/0055-a-copy-of-each-game-for-each-player.md), [ADR 0056](adr/0056-a-record-assigned-to-an-account-by-its-code.md)): the host assigns a player record to an account by the account's code, the account confirms, and either side can cancel; no invitation, link, QR code or join code. Done: a copy of each settled game for each player in it, cut from its summary and written by the host's app, which the account linked to the record reads and nothing else of the space; assigning and confirming, where the host assigns a record by the account's code on its page, the account confirms or declines on 我的, and either side ends it on the edit page or in settings; and the pages, where the games from other hosts join the account's own on 我的 and each opens read-only on the player's own results ([ADR 0058](adr/0058-a-players-games-from-other-hosts-are-read-online.md)). Still to do: merging two records of one person
4. More rights: assistants who record for a host, a second factor for hosts, signing out everywhere, and deleting an account with its 30 days of grace

Ahead of accounts, in guest mode: players who share a name, numbered records, avatars and a player's page ([ADR 0043](adr/0043-namesakes-in-a-space.md)).

- Leave room for plans and entitlements (monthly / per game), no payments yet

## Before a first release

The organizer's order of 2026-11-21, all done. The first hosted project has been online since 2026-11-27; its sending domain is still to come (M6, step 1):

- [x] Dark whatever the device is set to
- [x] The interface in English as well as Chinese, with a language setting on 我的 ([ADR 0047](adr/0047-interface-text-in-typed-catalogs.md))
- [x] Sharing: an image of a game's whole result, and one for each player's own, both laid out like the settlement page
- [x] Insurance: how it ties into the game, its flow, and its summary of a hand ([ADR 0048](adr/0048-undoing-an-insurance-hand-keeps-later-stacks.md))
- [x] The host's pages, the figures above all: 收益 on 我的, with income by kind, by month and by game, and what is still to come in ([ADR 0049](adr/0049-settled-games-keep-a-summary.md)). 转账 on 我的, with what is still to come in and to go out by person, ticks kept with their time, and bad debts set aside. A player's page with what they won and lost and how they pay, each record with a number and an avatar. Players who share a name, told apart by a suffix in a game and by number elsewhere ([ADR 0043](adr/0043-namesakes-in-a-space.md))

## M7 and beyond

- Player app: a link to a game's result for players without an account. Signed-in players are covered by M6
- Capacitor packaging for iOS / Android
- China version: Supabase instance and CDN in China (requires ICP filing), phone number / WeChat sign-in
- Payments: Stripe (Australia), WeChat Pay / Alipay (China)
