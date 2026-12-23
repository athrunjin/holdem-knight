# Notice

Hold’em Knight · Tablebook\
Copyright © 2026 Cheng Jin

## The code

The code and the documentation in this repository are licensed under the GNU Affero General Public License, version 3 only
(SPDX: `AGPL-3.0-only`), except for what is listed below. The full text is in [LICENSE](LICENSE). It comes with no warranty.

Versions of this repository from before the license was added were published with all rights reserved. The license covers
the versions that contain it.

## The brand is not licensed

The names "Hold’em Knight", "Holdem Knight" and "有局", the logo, the icons, the wordmarks and the share images are not
licensed under the AGPL, and no trademark right is granted (AGPL section 7(e)). All rights in them are reserved. They are:

- `docs/brand/`, except the scripts (`*.py`), the font licenses and the color values in `06-color/`
- in `apps/web/public/`: `apple-touch-icon.png`, `emblem-on-dark.svg`, `favicon.ico`, `favicon.svg`, `og-image.png` and `pwa-*.png`
- the drawing in `apps/web/src/components/BrandMark.tsx`

You may keep them in an unmodified copy of this repository, and name the project to say where your version comes from.
A version you change, or a service you run for others, needs a name and a logo of its own.

## Third-party material in this repository

| What | Where | License |
| --- | --- | --- |
| Kangaroo icon from Material Design Icons, Pictogrammers | `apps/web/src/components/CurrencyIcon.tsx` | Apache License 2.0, [text](LICENSES/Apache-2.0.txt) |
| Google "G" logo | `apps/web/public/google-g.svg` | A trademark of Google LLC, shown on the sign-in button as Google's branding guidelines ask. Not licensed by this project |
| Outlines of Cinzel and Noto Serif SC in the wordmarks | `docs/brand/` | The fonts are under the SIL Open Font License 1.1, [texts](docs/brand/08-source/fonts-licenses/) |
| The evaluator agent, adapted from ECC | `.claude/agents/gan-evaluator.md` | MIT, [notice](.claude/ECC-NOTICE.md) |

The packages the app is built from are listed in `pnpm-lock.yaml` and keep their own licenses. The build puts the licenses
of those it contains next to the app, in `/third-party-licenses.txt`, and stops when a package has none or one that is not
on the list in `apps/web/build/third-party-licenses.ts`.
