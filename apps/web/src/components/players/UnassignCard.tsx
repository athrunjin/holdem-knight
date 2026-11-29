import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { InPlace, StepBack, useOnlineAgain } from "@/components/account/StepBack";
import { refetchAssignments, type SpaceAssignment, useCancelAssignment } from "@/data/assignments";
import { t } from "@/i18n";
import { dayLabel } from "@/lib/day-label";
import { still } from "@/lib/motion";
import { AccountName } from "./RecordAccount";

/** How long the card takes to close once unassigned, in milliseconds */
const CLOSE_MS = 250;

/**
 * On the edit page of a record assigned to an account: the account, and 取消分配, which opens in
 * place to be confirmed. Unassigned, the card closes and the page stays as it is.
 */
export function UnassignCard({ assignment }: { assignment: SpaceAssignment }) {
  const queryClient = useQueryClient();
  const cancel = useCancelAssignment({ refetch: false });
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const result = cancel.data;
  // 需要联网 goes once the connection is back
  useOnlineAgain(() => {
    if (cancel.data === "offline") cancel.reset();
  });
  const failure =
    result === "offline"
      ? t.players.assign.offline
      : cancel.isError || (result !== undefined && result !== "cancelled" && result !== "changed")
        ? t.players.assign.unassignFailed
        : undefined;

  // Closed, the assignments are read again, and the card goes with it
  useEffect(() => {
    if (!closed) return;
    const timer = window.setTimeout(
      () => void refetchAssignments(queryClient),
      still() ? 0 : CLOSE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [closed, queryClient]);

  return (
    <InPlace open={!closed}>
      <section className="rounded-2xl border border-line bg-surface px-4">
        {/* Where the host reads the account a record is assigned to, and since when: its page
            shows nothing of it */}
        <div className="flex min-h-12 items-center gap-3 py-1.5 text-sm">
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0">
              <span className="shrink-0 pr-1 text-muted">{t.players.assign.account}</span>
              <AccountName assignment={assignment} />
            </p>
            <p className="text-xs text-muted">
              {t.players.assign.since(dayLabel(assignment.confirmedAt ?? assignment.assignedAt))}
            </p>
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="unassign-step"
            disabled={cancel.isPending}
            onClick={() => setOpen((was) => !was)}
            className="-mr-2 min-h-11 min-w-11 shrink-0 px-2 font-medium text-highlight disabled:opacity-60"
          >
            {t.players.assign.unassign}
          </button>
        </div>
        <StepBack
          id="unassign-step"
          open={open}
          note={t.players.assign.unassignNote}
          confirmLabel={t.players.assign.confirmUnassign}
          working={cancel.isPending}
          failure={failure}
          onBack={() => setOpen(false)}
          onConfirm={() =>
            cancel.mutate(assignment.id, {
              onSuccess: (status) => {
                if (status === "cancelled") setClosed(true);
                // Changed from elsewhere meanwhile: the step folds, so a second tap cannot end the
                // assignment that stands now, and the page reads how it stands
                if (status === "changed") {
                  setOpen(false);
                  void refetchAssignments(queryClient);
                }
              },
            })
          }
        />
      </section>
    </InPlace>
  );
}
