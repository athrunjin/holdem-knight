import { playerNumberText } from "@holdem-knight/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import {
  type MyAssignment,
  refetchAssignments,
  useConfirmAssignment,
  useDeclineAssignment,
  useMyAssignments,
} from "@/data/assignments";
import { t } from "@/i18n";
import { still } from "@/lib/motion";
import { LEAVE_MS, Leaving, recordLabel, useOnlineAgain } from "./StepBack";

const text = t.me.records;

/** How long a request withdrawn meanwhile says so before it leaves, in milliseconds */
const WITHDRAWN_MS = 1600;

/** A day kept as `2026-11-21`, as 11月21日 */
export function dayName(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return t.me.income.day(month ?? 1, date ?? 1);
}

/** A record's name and number as the account is told them, as 阿杰 #0001 */
export const recordOf = ({ recordName, recordNumber }: MyAssignment) =>
  recordLabel(recordName, recordNumber === undefined ? undefined : playerNumberText(recordNumber));

/** What the request is of: the record, its settled games and their days, or that it has none. */
export function detailsOf(assignment: MyAssignment): string[] {
  const { games, firstDay, lastDay } = assignment;
  const record = text.record(recordOf(assignment));
  if (games === 0 || firstDay === undefined || lastDay === undefined) {
    return [record, text.noGames];
  }
  const days =
    firstDay === lastDay ? dayName(firstDay) : text.span(dayName(firstDay), dayName(lastDay));
  return [record, text.games(games), days];
}

/** The requests addressed to the account, oldest first. */
export function pendingOf(assignments: readonly MyAssignment[] | null | undefined) {
  return (assignments ?? [])
    .filter(({ status }) => status === "pending")
    .toSorted((a, b) => a.assignedAt.localeCompare(b.assignedAt));
}

/**
 * One request: who would assign which record, and 拒绝 and 确认, which act at once. Done, it
 * leaves; withdrawn meanwhile, it says so for a moment and leaves.
 */
function RequestCard({ assignment, onLeave }: { assignment: MyAssignment; onLeave: () => void }) {
  const confirm = useConfirmAssignment({ refetch: false });
  const decline = useDeclineAssignment({ refetch: false });
  const [withdrawn, setWithdrawn] = useState(false);
  // The one given last, so the wait below is not started again as the page renders
  const leave = useRef(onLeave);
  leave.current = onLeave;
  const working = confirm.isPending || decline.isPending;
  // 需要联网 goes once the connection is back
  useOnlineAgain(() => {
    if (confirm.data === "offline") confirm.reset();
    if (decline.data === "offline") decline.reset();
  });
  const result = confirm.data ?? decline.data;
  const failure =
    result === "offline"
      ? text.offline
      : confirm.isError ||
          decline.isError ||
          (result !== undefined &&
            result !== "confirmed" &&
            result !== "declined" &&
            result !== "gone")
        ? text.failed
        : undefined;

  useEffect(() => {
    if (!withdrawn) return;
    const timer = window.setTimeout(() => leave.current(), WITHDRAWN_MS);
    return () => window.clearTimeout(timer);
  }, [withdrawn]);

  const settled = (status: string) => {
    if (status === "confirmed" || status === "declined") onLeave();
    if (status === "gone") setWithdrawn(true);
  };

  return (
    <section
      aria-busy={working || undefined}
      className="rounded-2xl border border-highlight bg-surface px-4 py-3"
    >
      <div className="flex items-start gap-3">
        <PlayerAvatar id={assignment.spaceId} name={assignment.hostName} size="sm" />
        <div className="min-w-0 flex-1">
          {/* It wraps and is never cut off: the host's name is what the card is about */}
          <p className="flex min-h-8 items-center text-sm [overflow-wrap:anywhere]">
            <span>
              <span className="font-medium">{assignment.hostName}</span> {text.wantsToAssign}
            </span>
          </p>
          {/* Wraps only between items: each carries the `·` before it, out of sight where it starts a line */}
          <p className="overflow-hidden text-xs leading-snug text-muted tabular-nums">
            <span className="-ml-3 flex flex-wrap">
              {detailsOf(assignment).map((item) => (
                <span key={item} className="whitespace-nowrap">
                  <span className="inline-block w-3 text-center" aria-hidden>
                    ·
                  </span>
                  {item}
                </span>
              ))}
            </span>
          </p>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">{text.note}</p>
      {withdrawn ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {text.withdrawn}
        </p>
      ) : (
        failure !== undefined && (
          <p role="alert" className="mt-2 text-sm text-highlight">
            {failure}
          </p>
        )
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={working || withdrawn}
          onClick={() => decline.mutate(assignment.id, { onSuccess: settled })}
          className="min-h-12 rounded-xl border border-line px-2 text-sm font-medium disabled:opacity-60"
        >
          {text.decline}
        </button>
        <button
          type="button"
          disabled={working || withdrawn}
          onClick={() => confirm.mutate(assignment.id, { onSuccess: settled })}
          className="min-h-12 rounded-xl bg-accent px-2 text-sm font-semibold text-accent-text disabled:opacity-60"
        >
          {text.confirm}
        </button>
      </div>
    </section>
  );
}

/**
 * On 我的, signed in, at the top of both faces: a card for each record a host would assign to the
 * account, oldest first. A read that fails shows none. A card that is done leaves, and the
 * assignments are read again once it has.
 */
export function AssignmentRequests() {
  const queryClient = useQueryClient();
  const { data } = useMyAssignments();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  // Not known, as offline: no card
  const requests = pendingOf(data);

  // Once a card has left, what is addressed to the account is read again
  useEffect(() => {
    if (leaving.size === 0) return;
    const timer = window.setTimeout(
      () => void refetchAssignments(queryClient),
      still() ? 0 : LEAVE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [leaving, queryClient]);

  if (requests.length === 0) return null;
  return (
    <div>
      {requests.map((assignment) => (
        <Leaving key={assignment.id} leaving={leaving.has(assignment.id)}>
          {/* 12px under each card, the last one's over the face */}
          <div className="pb-3">
            <RequestCard
              assignment={assignment}
              onLeave={() => setLeaving((was) => new Set(was).add(assignment.id))}
            />
          </div>
        </Leaving>
      ))}
    </div>
  );
}
