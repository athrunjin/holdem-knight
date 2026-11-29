import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { OwnTag } from "@/components/players/OwnTag";
import {
  type MyAssignment,
  refetchAssignments,
  useLeaveRecord,
  useMyAssignments,
} from "@/data/assignments";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { still } from "@/lib/motion";
import { recordOf } from "./AssignmentRequests";
import { LEAVE_MS, Leaving, StepBack, useOnlineAgain } from "./StepBack";

const text = t.me.records;

/** The day a moment falls on here, as 11月29日 */
function dayOf(at: string): string {
  const date = new Date(at);
  return t.me.income.day(date.getMonth() + 1, date.getDate());
}

/**
 * One host's record the account confirmed: the host with the Host tag, the record and since when,
 * and 退出, which opens in place under the row to be confirmed.
 */
function RecordRow({
  assignment,
  first,
  onLeft,
}: {
  assignment: MyAssignment;
  first: boolean;
  onLeft: () => void;
}) {
  const leave = useLeaveRecord({ refetch: false });
  const [open, setOpen] = useState(false);
  const result = leave.data;
  // 需要联网 goes once the connection is back
  useOnlineAgain(() => {
    if (leave.data === "offline") leave.reset();
  });
  const failure =
    result === "offline"
      ? text.offline
      : leave.isError || (result !== undefined && result !== "left" && result !== "gone")
        ? text.leaveFailed
        : undefined;
  const step = `leave-${assignment.id}`;

  return (
    <div className={cn("px-4", !first && "border-t border-line")}>
      <div className="flex min-h-14 items-center gap-3">
        <div className="min-w-0 flex-1 py-2">
          <p className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium">{assignment.hostName}</span>
            <OwnTag />
          </p>
          <p className="text-xs text-muted tabular-nums">
            {text.since(
              recordOf(assignment),
              dayOf(assignment.confirmedAt ?? assignment.assignedAt),
            )}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={step}
          disabled={leave.isPending}
          onClick={() => setOpen((was) => !was)}
          className="-mr-2 min-h-11 min-w-11 shrink-0 px-2 text-sm font-medium text-highlight disabled:opacity-60"
        >
          {text.leave}
        </button>
      </div>
      <StepBack
        id={step}
        open={open}
        note={text.leaveNote(assignment.hostName)}
        confirmLabel={text.confirmLeave}
        working={leave.isPending}
        failure={failure}
        onBack={() => setOpen(false)}
        onConfirm={() =>
          leave.mutate(assignment.id, {
            onSuccess: (status) => {
              // Gone meanwhile, as cancelled by the host: it leaves all the same
              if (status === "left" || status === "gone") onLeft();
            },
          })
        }
      />
    </div>
  );
}

/**
 * The settings page's 我的档案, signed in, with at least one record a host assigned and the account
 * confirmed: one row for each host, oldest first. A row left leaves, and the group goes with its
 * last row.
 */
export function MyRecords() {
  const queryClient = useQueryClient();
  const { data } = useMyAssignments();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  // Not known, as offline: no group
  const records = (data ?? [])
    .filter(({ status }) => status === "confirmed")
    .toSorted((a, b) =>
      (a.confirmedAt ?? a.assignedAt).localeCompare(b.confirmedAt ?? b.assignedAt),
    );

  // Once a row has left, the account's assignments are read again
  useEffect(() => {
    if (leaving.size === 0) return;
    const timer = window.setTimeout(
      () => void refetchAssignments(queryClient),
      still() ? 0 : LEAVE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [leaving, queryClient]);

  if (records.length === 0) return null;
  const staying = records.filter(({ id }) => !leaving.has(id));
  return (
    <Leaving leaving={staying.length === 0}>
      <section className="mt-5">
        <h2 className="mb-2 px-1 text-sm text-muted">{text.title}</h2>
        <div className="rounded-2xl border border-line bg-surface">
          {records.map((assignment) => (
            <Leaving key={assignment.id} leaving={leaving.has(assignment.id)}>
              <RecordRow
                assignment={assignment}
                first={assignment.id === records[0]?.id}
                onLeft={() => setLeaving((was) => new Set(was).add(assignment.id))}
              />
            </Leaving>
          ))}
        </div>
      </section>
    </Leaving>
  );
}
