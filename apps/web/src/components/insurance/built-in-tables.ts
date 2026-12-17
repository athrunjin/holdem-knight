import { BUILT_IN_RULES } from "@holdem-knight/core";
import { t } from "@/i18n";

/** The odds tables built in, named in the language in use. */
export const BUILT_IN_TABLES = BUILT_IN_RULES.map(({ id, rule }) => ({
  id,
  name: t.insurance.builtInTables[id],
  rule,
}));
