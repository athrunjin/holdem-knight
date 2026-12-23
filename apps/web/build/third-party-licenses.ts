import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

export const LICENSES_FILE = "third-party-licenses.txt";

/** What goes with the AGPL-3.0 (ADR 0067). A package under anything else stops the build until someone has looked at it. */
const ALLOWED = new Set([
  "MIT",
  "ISC",
  "0BSD",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "MPL-2.0",
  "OFL-1.1",
]);

/**
 * Packages whose code or styles end up in the build without being modules of it: what the build
 * tools write into it, and the service worker, which is built apart. Each is found from the one before it.
 */
const WRITTEN_IN = [
  ["tailwindcss"],
  ["vite"],
  ["vite", "rolldown"],
  ["vite-plugin-pwa"],
  ...["core", "precaching", "routing", "strategies"].map((part) => [
    "vite-plugin-pwa",
    "workbox-build",
    `workbox-${part}`,
  ]),
];

/** The folder of the package a module belongs to, or null for a module of the app itself. */
export function packageFolder(id: string): string | null {
  const file = id.replace(/^\0/, "").replace(/[?#].*$/, "");
  if (!file.includes("/node_modules/")) return null;
  for (let folder = dirname(file); folder.includes("/node_modules/"); folder = dirname(folder)) {
    const manifest = join(folder, "package.json");
    // Some packages have a package.json inside that only says { "type": "module" }
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).version) return folder;
  }
  return null;
}

function locate(chain: string[], start: string): string {
  let from = start;
  for (const name of chain) {
    let folder = from;
    while (!existsSync(join(folder, "node_modules", name, "package.json"))) {
      if (folder === dirname(folder)) throw new Error(`${name} was not found from ${from}`);
      folder = dirname(folder);
    }
    from = realpathSync(join(folder, "node_modules", name));
  }
  return from;
}

/** One text with the name, version, license and notices of each package. Throws on one that cannot be shipped as it is. */
export function licensesText(folders: Iterable<string>): string {
  const entries = new Map<string, string>();
  const problems: string[] = [];
  for (const folder of folders) {
    const { name, version, license } = JSON.parse(
      readFileSync(join(folder, "package.json"), "utf8"),
    );
    const title = `${name} ${version}`;
    if (entries.has(title)) continue;
    const texts = readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /^(licen[cs]e|copying|notice)/i.test(entry.name))
      .map((entry) => entry.name)
      .sort()
      .map((file) => readFileSync(join(folder, file), "utf8").trim());
    if (!ALLOWED.has(license)) problems.push(`${title}: license ${license}`);
    if (texts.length === 0) problems.push(`${title}: no license text in the package`);
    entries.set(title, [`${title} (${license})`, ...texts].join("\n\n"));
  }
  if (problems.length > 0) throw new Error(`Third-party licenses:\n${problems.join("\n")}`);
  const intro = "This app contains the packages below, each under its own license.";
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, text]) => text);
  return `${[intro, ...sorted].join(`\n\n${"-".repeat(80)}\n\n`)}\n`;
}

/** Puts the licenses of everything the build contains next to it, since the bundle itself drops them. */
export function thirdPartyLicenses(): Plugin {
  return {
    name: "third-party-licenses",
    apply: "build",
    generateBundle() {
      const root = dirname(fileURLToPath(new URL(".", import.meta.url)));
      const folders = [...this.getModuleIds()]
        .map(packageFolder)
        .filter((folder) => folder !== null);
      for (const chain of WRITTEN_IN) folders.push(locate(chain, root));
      this.emitFile({ type: "asset", fileName: LICENSES_FILE, source: licensesText(folders) });
    },
  };
}
