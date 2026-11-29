import { t } from "@/i18n";

/** The day a moment falls on where the app is used, as 11月29日 or Nov 29 */
export function dayLabel(at: string): string {
  const date = new Date(at);
  return t.me.income.day(date.getMonth() + 1, date.getDate());
}
