<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/05-lockup/lockup-appicon-on-dark.svg" />
    <img src="docs/brand/05-lockup/lockup-appicon-on-light.svg" alt="Hold’em Knight · Tablebook" width="480" />
  </picture>
</h1>

An assistant for organizers of live Texas Hold'em games. It handles these jobs at the table:

- **Buy-in ledger and settlement**: records each player's buy-ins, rebuys and cash-outs, checks the balance when the game ends, and works out who pays whom
- **Insurance calculator**: odds, payout and break-even amounts from the number of outs
- **Timing and dealer fees**: charges by each player's time at the table
- **Rake**: calculates the rake for each pot according to your rules
- **Regular player list**: pick a player quickly by name or pinyin initials
- **Reports**: what the games brought in, what is still owed, and each player's games, winnings and losses over a period

It works on phones, tablets and computers, and can be added to the home screen to open like an app. Its interface is in Simplified Chinese and English. It can be used as a guest, with the records on the device, or with an account, whose records are kept in the cloud as well.

> Live site: <https://holdem-knight.pages.dev/>, used by a small group of acquaintances. The ledger, timing, insurance and rake are in use, and accounts (M6) are being built in steps; see the [roadmap](docs/ROADMAP.md).

## Tech stack

| Layer         | Choice                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| Form          | PWA (packaged with Capacitor for the app stores later)                    |
| Front end     | React 19 + TypeScript + Vite + TanStack Router                            |
| UI            | Tailwind CSS v4 (components owned in the repo, in the style of shadcn/ui) |
| Languages     | Chinese and English, in typed catalogs under `apps/web/src/i18n`          |
| State         | React state (UI) + TanStack Query (stored and remote data)                |
| Local storage | Dexie / IndexedDB (a guest's records, and a copy of an account's)         |
| Back end      | Supabase (accounts; can be deployed per region)                           |
| Tooling       | pnpm monorepo · Biome · Vitest + fast-check · Playwright · GitHub Actions |

The reasons behind each choice are in the [architecture decision records (ADRs)](docs/adr/).

## Project structure

```
apps/
  web/                # PWA front end: UI, routing, interaction
packages/
  core/               # Business core: money, settlement, insurance, rake, timing (pure functions, no UI or database)
  db/                 # Supabase database: SQL migrations and tests of its row-level security
scripts/              # Development tools for the local Supabase: a standard seed, and captures of pages
docs/
  ROADMAP.md          # Roadmap and milestones
  CONTEXT.md          # Confirmed rules and background
  IMPROVEMENTS.md     # Discussions of improvements, and how each was decided
  adr/                # Architecture decision records
  design/             # Visual guide and visual review
  testing/            # Manual test plans
.github/workflows/    # Continuous integration
```

Dependencies only point from `apps` to `packages`, and `packages/core` depends on no other package.
All money logic lives in `core`, so a future server, player app or native app can reuse it.

## Local development

Requires Node.js 22.22.2 or later (`.nvmrc` has the version CI uses) and pnpm 10 (run `corepack enable` to get it).

```bash
pnpm install       # Install dependencies
pnpm dev           # Start the dev server (phones on the same Wi-Fi can use the LAN address)
pnpm test          # Run unit tests
pnpm check         # Full pre-commit check: lint + types + tests + build
```

### Mobile ledger test

The Playwright test runs as a guest in a fresh Chromium profile at widths of 360, 393 and
412 px. It starts a local preview of the web build on port 4173 and stops it afterwards.
No account or local Supabase is needed.

```bash
pnpm --filter @holdem-knight/scripts exec playwright install --only-shell chromium
pnpm build         # Rebuild after changing the app
pnpm test:e2e
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for branch names, commit message format and coding standards.

Issues are welcome: bugs, questions and ideas. Code from others is not accepted for now, see [CONTRIBUTING.md](CONTRIBUTING.md#contributions-from-others).

## License

Copyright © 2026 Cheng Jin.

The code is open source under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). You may use it, commercially as well, change it and pass it on. If you pass on a changed version, or let others use one over a network, you have to offer them its source code under the same license.

The name, the logo and the icons are not included: a changed version needs its own. [NOTICE.md](NOTICE.md) lists them, and the third-party material in this repository.
