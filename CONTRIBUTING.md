# Contributing

## Contributions from others

Issues are welcome: bugs, questions and ideas. Leave out the names, results and backups of real games, since issues are public.

**Pull requests with code from others are not accepted for now.** One person holds the copyright in the code, which keeps it
possible to change its license later or to offer it under a second one. Code from others would need an agreement for that
first. The license lets you change the code in a fork of your own.

The rest of this page is for work on this repository itself.

## Branches

- `main` is always releasable. It only changes through pull requests, and CI must pass.
- Feature branches start from `main` and are named `<type>/<short-description>`, for example `feat/buy-in-ledger` or `fix/settlement-rounding`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/):

```
<type>(<scope>): <description>
```

| Type       | Purpose                       |
| ---------- | ----------------------------- |
| `feat`     | New feature                   |
| `fix`      | Bug fix                       |
| `refactor` | Refactor (no behavior change) |
| `test`     | Tests                         |
| `docs`     | Documentation                 |
| `chore`    | Build, dependencies, config   |
| `ci`       | Continuous integration        |

The scope is a package or feature name: `core`, `web`, `settlement`, `insurance` and so on.

Example: `feat(core): compute minimal settlement transfers`

## Language

Everything in the repository and on GitHub is written in English: commit messages, branch names,
pull requests, issues, comments, documentation, code comments and test names.

Two things are in Simplified Chinese: the app's interface text, which is in English as well
([ADR 0047](docs/adr/0047-interface-text-in-typed-catalogs.md)), and sample data in tests that exercise Chinese names.

## Code

- TypeScript strict mode, no `any`.
- Money always uses `Cents` (integer cents) from `@holdem-knight/core`, never floating-point arithmetic. See [ADR 0004](docs/adr/0004-money-as-integer-cents.md).
- Business rules go in `packages/core`. UI components only handle display and interaction.
- Calculations in `core` must have unit tests. Anything that conserves money also gets a fast-check property test.
- Run `pnpm check` before committing. `pnpm format` fixes formatting.

## Interface changes

How the app looks and moves is written in the [visual guide](docs/design/README.md). A change to what the app shows:

1. is built from the guide's tokens and components, and says in its plan what is new;
2. passes `pnpm check`;
3. goes through the [visual review](docs/design/review.md) in the preview: 360, 393 and 412px wide, then 768, 1024 and 1440px, dark, in Chinese and in English, through its states and animations;
4. has its blockers fixed, and lists in the pull request what was reviewed, what was measured, what is left open and what was not looked at;
5. is read by the organizer on a phone from the preview build;
6. adds to the guide any decision from that reading the guide did not have.

A change with nothing to see skips the review and says so ([ADR 0050](docs/adr/0050-a-visual-guide-and-a-visual-review.md)).

## Architecture decisions

When a choice affects the long-term structure (a new dependency, a data model change, a layering change),
add a decision record to `docs/adr/`. Number it next in sequence and follow the format of the existing files.
