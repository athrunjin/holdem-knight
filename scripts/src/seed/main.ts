/**
 * `pnpm seed:local` makes the standard scenario on the local Supabase and writes
 * `gan-harness/seed/scenario.local.json`; `pnpm seed:local --clean` deletes it, and
 * `pnpm seed:local --future` adds host A's records from a newer version to it (ADR 0061). Each
 * refuses any stack that is not on this machine before it writes anything.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { localClients } from "../local/guard";
import { SEED_ACCOUNTS, SEED_DIR, SEED_PASSWORD } from "./accounts";
import { type Counts, clean, seed, seedFuture } from "./seed";

const ROOT = join(import.meta.dirname, "../../..");

const line = (counts: Counts) =>
  Object.entries(counts)
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== "--clean" && arg !== "--future");
  if (unknown.length > 0 || args.length > 1) {
    throw new Error(`Unknown argument ${args.join(" ")}: use one of --clean or --future`);
  }
  const clients = localClients();
  const dir = join(ROOT, SEED_DIR);
  const file = join(dir, "scenario.local.json");

  if (args.includes("--future")) {
    if (!existsSync(file)) throw new Error("No scenario.local.json: run pnpm seed:local first");
    const future = await seedFuture(clients);
    const scenario = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    writeFileSync(file, `${JSON.stringify({ ...scenario, future }, null, 2)}\n`);
    console.log(
      [
        `Added records from a newer version to A's books (${clients.url})`,
        `  a/${future.locked.id} ${future.locked.name}: locked by ${future.locked.futureEvent} and ${future.locked.futureHand}`,
        `  a/${future.unreadable.id}: status "${future.unreadable.status}", on no list`,
        `Wrote ${join(SEED_DIR, "scenario.local.json")} (future)`,
      ].join("\n"),
    );
    return;
  }

  if (args.includes("--clean")) {
    const { removed, left } = await clean(clients);
    console.log(`Removed: ${line(removed)}`);
    console.log(`Left: ${line(left)}`);
    return;
  }

  const scenario = await seed(clients);
  mkdirSync(dir, { recursive: true });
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
