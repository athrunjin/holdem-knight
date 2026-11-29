import type { ReactNode } from "react";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";

/**
 * Marks the host's own record wherever players are listed (ADR 0051): a small muted pill, the
 * shape of the guest's sign-in pill on 我的 but not gold, as it is a fact and not an action. The
 * same pill names whose game a game the account played is, a long name cut short in it.
 */
export function OwnTag({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-lg border border-line px-1.5 text-xs leading-5 font-medium text-muted",
        children === undefined ? "shrink-0" : "min-w-0 truncate",
        className,
      )}
    >
      {children ?? t.ui.roleSwitch.host}
    </span>
  );
}
