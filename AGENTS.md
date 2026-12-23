# AGENTS.md

Project rules for AI coding agents, the same text for every client. `CLAUDE.md` is the single line `@AGENTS.md`; rules are not written there. Human developers should start with README.md and CONTRIBUTING.md.

## Project

An assistant (PWA) for organizers of live Texas Hold'em games: buy-in ledger, settlement, insurance, rake, timing and player reports.
The product name is Hold’em Knight (Chinese name, on record only: 有局). It is built for organizers, phone and tablet first. Interface text is in Simplified Chinese and English, Chinese first.
The roadmap is in docs/ROADMAP.md, confirmed rules and background are in docs/CONTEXT.md,
discussions of feature and process improvements are in docs/IMPROVEMENTS.md,
the visual guide and the visual review are in docs/design/,
and manual test plans handed to testers are in docs/testing/.

## Common commands

```bash
pnpm install          # Install dependencies
pnpm dev              # Start the dev server (apps/web)
pnpm test             # All unit tests
pnpm typecheck        # Type check
pnpm lint             # Biome check; pnpm format fixes issues
pnpm check            # Full pre-commit check: lint + typecheck + test + build
pnpm db:start         # Start the local Supabase and apply the migrations (needs Docker)
pnpm db:env           # Point the dev server at it; without it the app has no sign-in and runs as a guest only
pnpm test:local       # Tests through its sign-in and API; pnpm db:reset empties it, pnpm db:stop stops it
pnpm seed:local       # The standard scenario on the local Supabase; --clean deletes it
pnpm capture:before   # Screenshots and row text of the pages that list games (needs the dev server on 5174)
```

## Structure and layers

- `packages/core`: pure business logic (money, settlement, insurance, rake, timing). Pure functions and types only,
  with no network, database or DOM access and no dependency on other packages. All money rules live here.
- `packages/db`: the Supabase database. SQL migrations in `supabase/migrations`, the local Supabase's configuration,
  and tests of its row-level security: all of them in an in-process Postgres with no Docker, the main ones again against
  the local Supabase (ADR 0044). A migration that has been applied to a project is never edited.
- `apps/web`: React 19 + Vite + TanStack Router (file routes in `src/routes/`;
  `routeTree.gen.ts` is generated and must be committed) + Tailwind v4. Display and interaction only.
- `scripts`: development tools for the local Supabase (`pnpm seed:local`, `pnpm capture:before`). They reuse the app's
  repository and helpers by the `@/` alias, so the seed writes as the app does; nothing imports `scripts`.
- Dependencies point from `apps` to `packages`, never the other way.

## Rules

- Money always uses `Cents` (integer cents) from `@holdem-knight/core`. Multiply by a fraction with `multiply` and an explicit rounding mode,
  and split with `allocate`. Never use floating-point arithmetic for money (ADR 0004).
- Timers record timestamps and compute differences. They never rely on a running interval (ADR 0001).
- The ledger is append-only events. To undo, append a reversal event; never change old records (ADR 0005).
- Storage goes through the repository interface: guest mode is local Dexie, account mode is Supabase (ADR 0005)
  with a copy on the device that is written first and sent after (ADR 0054).
  Pages import `repository` and `currentOrganizerId()` from `apps/web/src/data`, which answer for the books in use (ADR 0046).
  Both pass one set of tests, `repository-contract.ts`; behavior a repository must have goes there (ADR 0045).
- A game is settled by `settleBooks` in `core`, which the settlement page shows. A settled game keeps a
  `GameSummary` made from it, which reports read instead of the ledgers (ADR 0049).
- Calculations in `core` must have Vitest unit tests. Anything that conserves money also gets a fast-check property test.
- TypeScript strict mode, no `any`. Touch targets are at least 44px.
- Commit messages use Conventional Commits in English, for example `feat(core): compute minimal settlement transfers`.
- Everything in the repository and on GitHub is in English: commit messages, branch names, pull requests, issues, comments,
  documentation, code comments and test names. Interface text and Chinese sample data in tests stay in Chinese.
- Interface text goes in the catalogs under `apps/web/src/i18n`, Chinese first and every other language with it,
  and is read from `t` (ADR 0047). No Chinese text is written in components, routes or helpers.
  Discussions with the user are in Chinese.
- Decisions that affect the long-term structure get a new record in `docs/adr/`.
- A pull request that changes what the app shows adds a line to the release notes of the version it ships in
  (`apps/web/src/i18n/*/releases.ts`, Chinese and English) and bumps `appVersion` in `apps/web/package.json` (ADR 0059).

## Design

Table-felt green is the base and chip gold is the only accent color; dark is the only mode, whatever the device is set to. Tokens are defined in `apps/web/src/styles.css`.
The logo, icons and brand rules are in `docs/brand/README.md` (ADR 0021).

- How the app looks and moves is in `docs/design/README.md`: color, type, space, components, motion, the order of a page. Read it before planning or building anything the app shows, and build from its tokens and components.
- Every change to what the app shows goes through the visual review in `docs/design/review.md` after `pnpm check` and before it is handed over: in the preview at 360, 393 and 412px, then 768, 1024 and 1440px, dark, in Chinese and English, through its states and animations. Blockers are fixed first; the hand-over says what was reviewed, what was measured, what is left open and what was not looked at (ADR 0050).
- A decision the organizer makes about how something looks that the guide does not have is added to the guide in the same pull request.

## Working with Superpowers

Development sessions follow the Superpowers flow: brainstorming, a design, a plan, execution, verification before completion. Planning and coding happen in one session, which may hand tasks of its plan to subagents. Superpowers is a Claude Code plugin, enabled for this project on the organizer's machine in its local settings (not in git); its skills are named `superpowers:<name>`.

- The whole flow is for anything that changes what the app shows, a rule in `core` or the database, and every new feature.
  A typo or wording fix, a one- or two-line bug fix whose cause is clear, documents and dependency bumps skip brainstorming and the plan, but a bug is still traced to its cause first (`systematic-debugging`), `core` still gets its test first, and `pnpm check` still passes before the hand-over. When unsure, use the whole flow.
- Designs go in `local/superpowers/specs/` and plans in `local/superpowers/plans/`, never in git: the repository is public.
- Before starting any subagent, list how many, what each does and the model for each, and wait for the organizer's confirmation. Agreeing to a visual review covers its evaluator rounds.
- Finishing a branch means pushing it and opening a pull request. Never merge to `main` and never delete a branch or a worktree; the organizer merges.
- Brainstorming's visual companion starts with `SUPERPOWERS_DISABLE_TELEMETRY=1`, listens on 127.0.0.1 only and is started without `--open` unless asked.
- Install or update nothing, and leave `.claude/settings.local.json` alone; `superpowers:diagnosing-superpowers` is denied there on purpose.

## Visual review

A change to what the app shows gets a browser review by a second agent that did not write it: `gan-evaluator` (`.claude/agents`) runs `docs/design/review.md` on the running app through the Playwright MCP server of `.mcp.json`, grades its findings and scores the change.

- For changes to what the app shows only. Rules in `core`, the database and tooling are held by tests and review, not by a score.
- The session that built the change does the setup: `gan-harness/spec.md` from the plan the organizer agreed to (what changed, the pages, states and widths to review, "Done when" lines; no spec, no review), the folders `gan-harness/feedback`, `screenshots` and `seed`, screenshots of the spec's pages at 393px before the first change (`gan-harness/screenshots/before-*.png`, or `pnpm capture:before` below), the dev server on 5174, and the data, seeded in the Playwright browser on `http://handflow.localhost:5174` only (a backup to restore is copied to `gan-harness/seed/` first). The evaluator does not invent scope, start the server or run `pnpm check`.
- Each round the session starts the evaluator with the round number; it writes `gan-harness/feedback/feedback-NNN.md`, and the session fixes what it lists. At most 3 rounds; a pass is a weighted score of 8.0 or more with no Blocker open, and two rounds past stage 1 without a better score end it. After the last round the session runs `pnpm check` again and stops the dev server.
- It runs on a branch, never on `main`, one review at a time on a machine: the preview port 5174 and the local Supabase are shared.
- Claude Code's preview tool starts its dev servers from the main checkout. To serve a worktree, add an entry to `.claude/launch.json` that runs `pnpm -C <worktree> --filter web exec vite --port 5174 --strictPort`, start it by name, check that a file only the branch has is served, and remove the entry afterwards.
- The Playwright server and the evaluator use the main checkout's `gan-harness/`, not the worktree's: the spec, the feedback, the screenshots and a backup to restore (Me › Settings › Restore) go there. Give the evaluator those paths and the worktree's path for the code and the guide.
- The evaluator's findings never change a figure or a rule of `core`; a conflict is reported to the organizer, not settled by the review.
- A new worktree asks once whether to use the Playwright server of `.mcp.json`. A person answers that; a session started unattended waits on it.
- A pass is not acceptance. The pull request still says what was reviewed and what was not, and the organizer reads the preview on a phone.

### Seed and before-capture

For a change to what the app shows that needs data in accounts. Local Supabase only: the commands refuse any other.

1. `pnpm db:env`, then the dev server on 5174 (`.claude/launch.json`, "web-5174").
2. `pnpm seed:local`: host A 「老王」 on `http://player-a.localhost:5174` and player C 「阿杰K」 on
   `http://handflow.localhost:5174`, with A's games g1–g8 (four options at `+¥5,002.10` and at `+¥1,250,002.30`,
   three, one, none, owed with a bad debt, open, settling), A's record 阿杰 assigned to C and confirmed, and C's own c1.
   It clears its own accounts first, so it can be run again. A spec names rows by the ids and figures in
   `gan-harness/seed/scenario.local.json`; the emails and the password are printed and in `scripts/src/seed/accounts.ts`.
3. `pnpm capture:before` before the first change. It runs the Google Chrome installed on the machine, and writes
   `gan-harness/screenshots/before-<who>-<page>-<width>.png` and `gan-harness/seed/before.local.json` (each page's `main` text and each row's text, accessible name and link).
   `--pages a:/players/p-ajie,/me` and `--widths 360,393,412` narrow it. Read the JSON; open a screenshot only to check one.
   A run that fails leaves the last capture as it was; one that finishes replaces all of it.
4. At the end, `pnpm seed:local --clean`: it prints what it removed and 0 left.

A scenario the spec needs beyond this one goes in `scripts/src/seed/scenario.ts`, built with `core`'s functions.
