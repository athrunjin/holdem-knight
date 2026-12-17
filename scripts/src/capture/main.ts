/**
 * `pnpm capture:before` signs in as the seed's accounts in headless Chrome, each on its own origin,
 * and keeps what the pages that list games show before a change: a screenshot of each page at each
 * width, and in `gan-harness/seed/before.local.json` the text of its main and of each row of its
 * lists, with the rows' accessible names and links. It needs `pnpm seed:local` and the dev server
 * on 5174, and prints only what it wrote. Like the seed it is for the local Supabase alone: it
 * refuses a dev server on any other. The last capture is replaced once this one is whole.
 *
 *   --pages /,/me          routes to open, for both accounts; `a:/players/p-ajie` for one of them
 *   --widths 360,393,412   viewport widths in px
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";

import {
  HOST_A,
  PLAYER_C,
  SCREENSHOT_DIR,
  SEED_DIR,
  SEED_PASSWORD,
  type SeedAccount,
} from "../seed/accounts";
import { C_RECORD_ID } from "../seed/scenario";
import { assertLocalBackend, BACKEND_MODULE, staysOnThisMachine } from "./backend";
import { keepShots } from "./keep";
import { type CaptureOptions, captureOptions, slug } from "./options";

const ROOT = join(import.meta.dirname, "../../..");
const DEV_SERVER = "http://localhost:5174";
const HEIGHT = 800;

/** The pages that list games, for each account. */
const DEFAULT_PAGES: Record<SeedAccount["key"], readonly string[]> = {
  // 我的's Host face has no list of games; 收益 lists those with income still to come in
  a: ["/", "/me/income", `/players/${C_RECORD_ID}`],
  c: ["/", "/me"],
};

/** The module that says which Supabase the dev server is on, or nothing where none answers. */
async function backendModule(): Promise<string | undefined> {
  try {
    const answer = await fetch(`${DEV_SERVER}${BACKEND_MODULE}`, {
      signal: AbortSignal.timeout(10_000),
    });
    return answer.ok ? await answer.text() : undefined;
  } catch {
    return undefined;
  }
}

/** Settles once the page's reads are in and its rows have taken their size. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page
    .waitForFunction(() => !document.querySelector("main li.invisible"), undefined, {
      timeout: 10_000,
    })
    .catch(() => undefined);
  await page.waitForTimeout(400);
}

/** Opens the folded lists of a page (a section's heading is its button), so their rows are seen. */
async function unfoldLists(page: Page) {
  const folded = page.locator('main h2 button[aria-expanded="false"]');
  for (let tries = 0; tries < 5 && (await folded.count()) > 0; tries++) {
    await folded.first().click();
    await settle(page);
  }
}

async function signIn(browser: Browser, account: SeedAccount) {
  const context = await browser.newContext({
    locale: "zh-CN",
    colorScheme: "dark",
    viewport: { width: 393, height: HEIGHT },
    deviceScaleFactor: 1,
  });
  // Whatever a page asks for, nothing it sends leaves this machine
  await context.route(
    (url) => !staysOnThisMachine(url.href),
    (route) => route.abort(),
  );
  // Chinese, and the face this account is looked at in, before the app reads either
  await context.addInitScript(
    ([role]) => {
      localStorage.setItem("app.language", "zh");
      localStorage.setItem("app.role", JSON.stringify(role));
    },
    [account.role],
  );
  const page = await context.newPage();
  await page.goto(`${account.origin}/me/sign-in`);
  await page.locator('input[type="email"]').fill(account.email);
  await page.locator('input[type="password"]').fill(SEED_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/me/sign-in"), { timeout: 20_000 });
  await settle(page);
  return { context, page };
}

interface RowCapture {
  readonly text: string;
  readonly link: string | null;
  readonly linkName: string | null;
  readonly buttons: readonly string[];
  readonly aria: string;
}

async function rowsOf(page: Page): Promise<RowCapture[]> {
  const rows = page.locator("main li:has(a[href])");
  const found: RowCapture[] = [];
  for (const row of await rows.all()) {
    // No named functions in here: the runner would wrap them in a helper the page does not have
    const details = await row.evaluate((li) => {
      const link = li.querySelector<HTMLAnchorElement>("a[href]");
      const href = link ? new URL(link.href) : null;
      return {
        // biome-ignore lint/performance/useDomNodeTextContent: the text as it is shown is what a review compares
        text: (li as HTMLElement).innerText.trim(),
        link: href ? href.pathname + href.search : null,
        // biome-ignore lint/performance/useDomNodeTextContent: the text as it is shown is what a review compares
        linkName: link ? (link.getAttribute("aria-label") ?? link.innerText).trim() : null,
        buttons: [...li.querySelectorAll("button")].map((button) =>
          // biome-ignore lint/performance/useDomNodeTextContent: as above
          (button.getAttribute("aria-label") ?? button.innerText).trim(),
        ),
      };
    });
    found.push({ ...details, aria: await row.ariaSnapshot() });
  }
  return found;
}

type Captured = Record<string, Record<string, Record<string, unknown>>>;

/** Takes every page at every width into `dir`, and returns what they show. */
async function capture(dir: string, { pages, widths }: CaptureOptions) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const captured: Captured = {};
  let screenshots = 0;
  try {
    for (const account of [HOST_A, PLAYER_C]) {
      const routes = pages[account.key];
      if (routes.length === 0) continue;
      const { context, page } = await signIn(browser, account);
      const mine: Record<string, Record<string, unknown>> = {};
      for (const route of routes) {
        const byWidth: Record<string, unknown> = {};
        for (const width of widths) {
          await page.setViewportSize({ width, height: HEIGHT });
          await page.goto(`${account.origin}${route}`);
          await settle(page);
          await unfoldLists(page);
          const file = join(dir, `before-${account.key}-${slug(route)}-${width}.png`);
          await page.screenshot({ path: file, fullPage: true });
          screenshots++;
          byWidth[width] = {
            url: page.url(),
            main: await page
              .locator("main")
              // biome-ignore lint/performance/useDomNodeTextContent: Playwright's, the text as shown
              .innerText()
              .catch(() => null),
            rows: await rowsOf(page),
          };
        }
        mine[route] = byWidth;
      }
      captured[account.key] = mine;
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return { captured, screenshots };
}

async function main() {
  const options = captureOptions(process.argv.slice(2), DEFAULT_PAGES);
  const module = await backendModule();
  if (module === undefined) {
    throw new Error(
      `The dev server is not running on ${DEV_SERVER}. Start it (.claude/launch.json "web-5174") after \`pnpm db:env\`, then run this again.`,
    );
  }
  assertLocalBackend(module);

  const { captured, screenshots } = await keepShots(join(ROOT, SCREENSHOT_DIR), (dir) =>
    capture(dir, options),
  );

  const { widths } = options;
  mkdirSync(join(ROOT, SEED_DIR), { recursive: true });
  writeFileSync(
    join(ROOT, SEED_DIR, "before.local.json"),
    `${JSON.stringify({ capturedAt: new Date().toISOString(), widths, pages: captured }, null, 2)}\n`,
  );
  const pageCount = Object.values(captured).reduce(
    (all, mine) => all + Object.keys(mine).length,
    0,
  );
  console.log(`Captured ${pageCount} pages at ${widths.join(", ")}px (zh, dark).`);
  console.log(
    `Wrote ${screenshots} screenshots to ${SCREENSHOT_DIR}/before-<who>-<page>-<width>.png`,
  );
  console.log(`Wrote ${join(SEED_DIR, "before.local.json")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
