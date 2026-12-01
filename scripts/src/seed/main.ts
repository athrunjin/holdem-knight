/**
 * `pnpm seed:local` makes the standard scenario on the local Supabase and writes
 * `gan-harness/seed/scenario.local.json`; `pnpm seed:local --clean` deletes it. Both refuse any
 * stack that is not on this machine before they write anything.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { localClients } from "../local/guard";
import { SEED_ACCOUNTS, SEED_DIR, SEED_PASSWORD } from "./accounts";
import { type Counts, clean, seed } from "./seed";

const ROOT = join(import.meta.dirname, "../../..");

const line = (counts: Counts) =>
  Object.entries(counts)
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== "--clean");
  if (unknown.length > 0) {
    throw new Error(`Unknown argument ${unknown.join(" ")}: the only one is --clean`);
  }
  const clients = localClients();

  if (args.includes("--clean")) {
    const { removed, left } = await clean(clients);
    console.log(`Removed: ${line(removed)}`);
    console.log(`Left: ${line(left)}`);
    return;
  }

  const scenario = await seed(clients);
  const dir = join(ROOT, SEED_DIR);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "scenario.local.json");
  writeFileSync(file, `${JSON.stringify(scenario, null, 2)}\n`);

  const out = [`Seeded the local Supabase (${clients.url}); password ${SEED_PASSWORD}`];
  for (const account of SEED_ACCOUNTS) {
    const { code } = scenario.accounts[account.key];
    out.push(
      `${account.key.toUpperCase()} ${account.displayName} ${account.email} on ${account.origin} (code ${code})`,
    );
  }
  for (const host of scenario.hosts) {
    out.push(`${host.key} ${host.displayName} ${host.email} (a record of C's, confirmed)`);
  }
  for (const game of scenario.games) {
    const marks = [game.marks.owed && "owed", game.marks.badDebt && "bad debt"].filter(Boolean);
    out.push(
      `  ${game.owner}/${game.id} ${game.state} ${game.currency} ${game.blinds} ${game.ratio}${game.hostFigure ? ` ${game.hostFigure}` : ""}` +
        ` [${game.options.join(",")}]${marks.length > 0 ? ` ${marks.join(", ")}` : ""}`,
    );
  }
  out.push(`Rows: ${line(scenario.counts)}`);
  out.push(`Wrote ${join(SEED_DIR, "scenario.local.json")}`);
  console.log(out.join("\n"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
