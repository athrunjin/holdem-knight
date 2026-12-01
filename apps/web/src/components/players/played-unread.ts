/**
 * Whether 我的's Player face says that other hosts' games need a connection. `null` is a read that
 * could not be made; `undefined`, one not made yet or not made at all, as for a guest.
 *
 * Either the account has records confirmed with other hosts and their games could not be read, or
 * the assignments themselves could not be read, as when the app starts with no connection, so
 * whether there are any such games is not known either. Never while something is still being read.
 */
export function otherHostsUnread(
  assignments: readonly unknown[] | null | undefined,
  confirmed: number,
  copies: readonly unknown[] | null | undefined,
): boolean {
  return assignments === null || (confirmed > 0 && copies === null);
}
