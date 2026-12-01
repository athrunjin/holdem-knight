/**
 * The seed's accounts, for the local Supabase only: A and C, who sign in, and the other hosts
 * whose records C also holds. The addresses are on `seed.localhost`,
 * which no mail ever reaches, and the password opens nothing but the local stack: they are
 * printed by the command so a session can sign in with them.
 */

/** One password for all, which the local stack accepts and production never sees. */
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

/** The accounts a session signs in as. */
export const SEED_ACCOUNTS = [HOST_A, PLAYER_C] as const;

/** Another host, who never signs in in the browser: C holds a record of theirs too. */
export interface OtherHost {
  readonly key: string;
  readonly displayName: string;
  readonly email: string;
}

const otherHost = (n: number, displayName: string): OtherHost => ({
  key: `h${n}`,
  displayName,
  email: `seed-h${n}@seed.localhost`,
});

/**
 * C's other hosts, in the order their records are assigned to C: one Latin name over 15
 * characters, one Chinese over 8, and so many that C's Host row runs past two lines at 360px.
 * h8 has games in AUD only.
 */
export const OTHER_HOSTS: readonly OtherHost[] = [
  otherHost(1, "Alexander Montgomery-Smith"),
  otherHost(2, "北京朝阳周末德州俱乐部"),
  otherHost(3, "小李"),
  otherHost(4, "Mike"),
  otherHost(5, "张大炮"),
  otherHost(6, "Sunny 周五局"),
  otherHost(7, "老周"),
  otherHost(8, "Bondi Night"),
];

/** Every address the seed makes, which `--clean` deletes. */
export const SEED_EMAILS: readonly string[] = [...SEED_ACCOUNTS, ...OTHER_HOSTS].map(
  ({ email }) => email,
);

/** Where the seed writes what it made, and the capture what it saw (git-ignored). */
export const SEED_DIR = "gan-harness/seed";
export const SCREENSHOT_DIR = "gan-harness/screenshots";
