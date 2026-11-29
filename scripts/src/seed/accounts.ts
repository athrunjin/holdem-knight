/**
 * The seed's two accounts, for the local Supabase only. The addresses are on `seed.localhost`,
 * which no mail ever reaches, and the password opens nothing but the local stack: they are
 * printed by the command so a session can sign in with them.
 */

/** One password for both, which the local stack accepts and production never sees. */
export const SEED_PASSWORD = "seed-local-only-2026";

export interface SeedAccount {
  /** How the scenario names the account */
  readonly key: "a" | "c";
  readonly role: "host" | "player";
  readonly displayName: string;
  readonly email: string;
  /** Where the account is used, so each keeps its own browser storage */
  readonly origin: string;
}

export const HOST_A: SeedAccount = {
  key: "a",
  role: "host",
  displayName: "老王",
  email: "seed-a@seed.localhost",
  origin: "http://player-a.localhost:5174",
};

export const PLAYER_C: SeedAccount = {
  key: "c",
  role: "player",
  displayName: "阿杰K",
  email: "seed-c@seed.localhost",
  origin: "http://handflow.localhost:5174",
};

export const SEED_ACCOUNTS = [HOST_A, PLAYER_C] as const;

/** Where the seed writes what it made, and the capture what it saw (git-ignored). */
export const SEED_DIR = "gan-harness/seed";
export const SCREENSHOT_DIR = "gan-harness/screenshots";
