/** What `pnpm capture:before` was asked to take, read whole before it does anything. */
import type { SeedAccount } from "../seed/accounts";

type PagesByAccount = Readonly<Record<SeedAccount["key"], readonly string[]>>;

export interface CaptureOptions {
  /** The routes to open for each account, none for one left out */
  readonly pages: PagesByAccount;
  /** Viewport widths in px */
  readonly widths: readonly number[];
}

/** The value after each option's name. */
function valuesOf(args: readonly string[]): { pages?: string; widths?: string } {
  const values: { pages?: string; widths?: string } = {};
  const left = args.filter((arg) => arg !== "--");
  for (let at = 0; at < left.length; at += 2) {
    const name = left[at];
    if (name !== "--pages" && name !== "--widths") {
      throw new Error(`Unknown argument ${name}: use --pages or --widths`);
    }
    const value = left[at + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
    values[name === "--pages" ? "pages" : "widths"] = value;
  }
  return values;
}

function pagesIn(given: string): PagesByAccount {
  const pages: Record<SeedAccount["key"], string[]> = { a: [], c: [] };
  for (const page of given.split(",").map((part) => part.trim())) {
    if (page === "") continue;
    const [, who, route] = /^(?:([ac]):)?(.*)$/.exec(page) ?? [];
    if (!route?.startsWith("/")) throw new Error(`A page is a route such as /me, not ${page}`);
    if (who !== "c") pages.a.push(route);
    if (who !== "a") pages.c.push(route);
  }
  if (pages.a.length + pages.c.length === 0) throw new Error("--pages names no page");
  return pages;
}

function widthsIn(given: string): number[] {
  const widths = given.split(",").map(Number);
  if (widths.some((width) => !Number.isInteger(width) || width < 200 || width > 3000)) {
    throw new Error("--widths takes whole numbers of px, such as 360,393,412");
  }
  return widths;
}

/** Throws on what it cannot read, so a mistyped option never costs the last capture. */
export function captureOptions(args: readonly string[], defaults: PagesByAccount): CaptureOptions {
  const { pages, widths } = valuesOf(args);
  return {
    pages: pages === undefined ? defaults : pagesIn(pages),
    widths: widthsIn(widths ?? "360,393,412"),
  };
}

/** A route as a file name: `/` is games, `/me/income` is me-income. */
export const slug = (route: string) =>
  route === "/" ? "games" : route.replace(/^\/|\/$/g, "").replace(/[^a-zA-Z0-9]+/g, "-");
