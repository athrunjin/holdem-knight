# 0067. The code under AGPL-3.0-only, without the brand

- Status: Accepted
- Date: 2026-12-23

## Context

The repository has been public since November 2026 with all rights reserved: others could look at the code but not use
it. On 2026-12-23 the organizer decided to make it open source under the AGPL-3.0. The app is a service that people use
over a network, and it may have paid plans later ([ADR 0003](0003-backend-supabase.md)).

All commits are the organizer's, so nobody else has to agree.

## Options considered

- **All rights reserved, as before.** Nothing to do, but it is not open source, and nobody can use or build on it.
- **MIT or Apache-2.0.** The simplest to use. Someone could run a changed, closed version as a service.
- **AGPL-3.0.** Anyone may use, change and sell it, and whoever lets others use a changed version, over a network as well,
  offers them its source. The organizer's choice.
- **"Only" or "or later".** With "or later", a future version of the license, not written yet, would apply too. With
  "only", the terms are the ones read today. The copyright is in one hand, so a later version can still be chosen then.
- **The brand with the code, or apart.** With the code, a changed version could carry the same name and logo, and players
  could not tell whose service holds their books.

## Decision

- The code and the documentation are under **AGPL-3.0-only**. `LICENSE` is the unchanged text of the Free Software
  Foundation, so that tools recognize it.
- The names, the logo, the icons and the share images are not licensed. `NOTICE.md` lists the files.
- Code from others is not accepted for now, issues are. With one copyright holder the license can still be changed, or a
  second one offered.
- The terms of use are about the service, not about the code: they no longer forbid what the license allows.
- The app links to its source, on the settings page. The license asks this of whoever runs a changed version; with the
  link in place, a fork only has to change its address.

## Consequences

- What was published under the license stays under it. A later change applies to later versions only.
- Anyone may run the app as a competing service, also for money, under another name and with the source of their changes.
- Every new dependency needs a license that goes with the AGPL-3.0. MIT, ISC, BSD, Apache-2.0, MPL-2.0 and OFL (fonts) do.
- Accepting code from others later needs a decision on its terms first.
