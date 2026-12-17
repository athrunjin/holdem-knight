import { t } from "@/i18n";

/**
 * The name of a control that says what a tap does and shows figures as well. A reader says a label
 * in place of what is inside, so the figures go in it: "Show the parts: +¥1,600".
 */
export function readerLabel(does: string, ...shown: readonly string[]) {
  return `${does}${t.common.colon}${shown.join(t.common.listSeparator)}`;
}
