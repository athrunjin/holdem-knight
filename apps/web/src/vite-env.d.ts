/// <reference types="vite/client" />

/**
 * The app's version, the release date and a digit as 2026.12.02.1, injected at build time from
 * `appVersion` in package.json (see vite.config.ts, ADR 0059)
 */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Where the Supabase project is. Missing where there is none, and the app then runs as a guest only. */
  readonly VITE_SUPABASE_URL?: string;
  /** The project's public key: row-level security decides what it may read and write. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /**
   * `off` closes making an account by email and password, and hides the password reset, until the
   * project has a sending domain: online builds set it. Missing, or `on`, both are open (ADR 0052).
   */
  readonly VITE_EMAIL_SIGN_UP?: "on" | "off";
}
