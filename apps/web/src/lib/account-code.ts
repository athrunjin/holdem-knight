/** How many characters an account's code has (`new_code()` in the database). */
export const ACCOUNT_CODE_LENGTH = 8;

/**
 * What was typed for an account's code, as the database reads it: without spaces or dashes, in
 * upper case. A code read out in two halves, or pasted with a space, is the same code.
 */
export const normalizeAccountCode = (text: string): string =>
  text.replace(/[\s-]/g, "").toUpperCase();

/**
 * Whether what was typed can still become a code: no more than 8 characters, each 0–9 or A–F, once
 * spaces and dashes are dropped. Anything else is refused as it is typed, as the hint says.
 */
export const mayBeAccountCode = (text: string): boolean =>
  /^[0-9A-F]{0,8}$/.test(normalizeAccountCode(text));

/**
 * The code that was typed, where it is one: 8 letters A–F or digits once spaces and dashes are
 * dropped. Anything else is not a code, and is never sent.
 */
export function parseAccountCode(text: string): string | undefined {
  const code = normalizeAccountCode(text);
  return /^[0-9A-F]{8}$/.test(code) ? code : undefined;
}
