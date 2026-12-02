# 0059. Versions by release date, and release notes in the catalogs shown once per version

- Status: Accepted
- Date: 2026-12-02

## Context

The app is a PWA that updates itself through its service worker, and the update toast offers a refresh
without forcing one. The organizer had no way to ask for a new version, no way to know what a refresh
brought, and no check when the app came back to the screen after hours in the background. The settings
page showed `0.1.0`, the npm version of `apps/web`, which no release had ever changed.

The organizer decided on 2026-12-02: a control that checks for updates, a dialog of what changed shown
after an update, and a check when the app comes back; the version as the release date and a digit.

## Options considered

- **Where the version is kept.** `version` in `apps/web/package.json` must be semver, which a four-part
  date is not. A separate file would be a second place to look. A field of its own in the same
  `package.json`, `appVersion`, read by `vite.config.ts` into `__APP_VERSION__` as before, keeps one
  source and every place that reads the version unchanged.
- **Where the release notes live.** A Markdown changelog would need parsing and a second translation
  path; notes fetched from a server would not work offline. The typed catalogs (ADR 0047) already hold
  every interface text in Chinese and English, and their types make a version missing in one language a
  compile error.
- **When they are shown.** On every update, on a first install too, or from a menu only. A first install
  has nothing to compare with, and a dialog on the first open would stand between a new organizer and the
  app.

## Decision

- The version is `YYYY.MM.DD.N`: the release date and a digit from 1 for each release that day, as
  `2026.12.02.1`. It is kept as `appVersion` in `apps/web/package.json` and read everywhere as
  `__APP_VERSION__`. `version` stays as npm's and is not shown.
- Release notes are a catalog section, `releases` in `apps/web/src/i18n/zh/releases.ts` and
  `en/releases.ts`, keyed by version, newest first, a few plain sentences each. The first is the running
  version. A unit test holds that both languages list the same versions in the same order, that every
  version is a real date and a digit, and that none appears twice. Nothing before `2026.12.02.1` is
  written.
- The notes of the running version are shown once after an update, in a read-only dialog, when the last
  version seen (`app.seen-version` in `localStorage`) differs from it; the running version is kept as the
  dialog closes. A first install keeps it at once and shows nothing. Over a sign-in page, books that are
  not open, or another dialog, nothing is shown or kept until the next load. Books that are still opening
  are waited for on the same load: once they have opened or stopped, it is decided once. A running version
  with no notes is kept without a word and nothing is shown. Without storage it is never shown. The
  settings' 更新内容 row shows every version's notes again.
- The settings' 版本更新 row checks on a tap (`registration.update()`), and the app checks when it comes
  back to the screen, at most once every 10 minutes (`app.update-checked-at`). The service worker is
  registered once, and the toast and the row read the same state. A new version is offered, never forced.
  The row's 10s limit is on `registration.update()` settling alone. A new worker found installing is
  followed by its `statechange` events with no time limit: waiting, the row says 有新版本; turned
  `redundant`, its install failed and the row says 没能检查; `activated` without ever waiting, as where no
  worker controlled the page yet, it replaced nothing and the row says 已是最新. A slow download is not a
  failed check.
- A pull request that changes what the app shows adds a line to the notes of the version it ships in and
  bumps the version (`CLAUDE.md`).

## Consequences

- Every release that changes what the app shows carries words for the organizer, in both languages, and
  the version tells when it was released.
- Two releases on the same day need the digit raised by hand; nothing checks that the date is the day of
  the release.
- The notes are part of the bundle. They are short, and older ones can be removed later in a decision of
  their own.
- A read-only dialog is an exception to the guide's rule that dialogs are for typing or long lists, made by
  the organizer for this dialog alone (`docs/design/README.md`, 2026-12-02).
