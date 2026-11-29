import type { Player } from "@holdem-knight/core";
import { useOnlineAgain } from "@/components/account/StepBack";
import {
  type SpaceAssignment,
  useSpaceAssignments,
  useWithdrawAssignment,
} from "@/data/assignments";
import { isOwnRecord } from "@/data/players";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";

/** How a record stands to an account (ADR 0056). */
export type RecordAccount =
  | { readonly status: "none" }
  | { readonly status: "pending" | "confirmed"; readonly assignment: SpaceAssignment };

/**
 * How this record stands to an account, where that is known: never for the host's own record,
 * nor for a guest's books or where the app cannot sign in, and not while the assignments are read
 * or when they could not be. Then nothing about an account is shown.
 */
export function useRecordAccount(player: Pick<Player, "id">): RecordAccount | undefined {
  // Not read yet, or not known: nothing shows
  const { data } = useSpaceAssignments();
  if (isOwnRecord(player) || data === undefined || data === null) return undefined;
  const assignment = data.find(({ playerId }) => playerId === player.id);
  return assignment ? { status: assignment.status, assignment } : { status: "none" };
}

/** The account's name, which gives way, and its code, which never does. */
export function AccountName({ assignment }: { assignment: SpaceAssignment }) {
  return (
    <>
      <span className="min-w-0 truncate">{assignment.displayName}</span>
      <span className="shrink-0 whitespace-pre text-muted tabular-nums">
        {" · "}
        {assignment.code}
      </span>
    </>
  );
}

/**
 * The line under a record's name on its page, starting where the name starts: the way to assign
 * it while it has no account, or the account it is assigned to. Waiting, there is no line; the
 * waiting row is at the top of the page.
 */
export function AccountLine({ state, onAssign }: { state: RecordAccount; onAssign: () => void }) {
  if (state.status === "none") {
    return (
      // One line of text under the name; its 44px target reaches 4px up, to where the name's
      // controls' targets end, and 20px down, to where the content under the header begins
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onAssign}
        className="relative flex min-w-11 items-center text-sm font-medium text-highlight before:absolute before:inset-x-0 before:-top-1 before:-bottom-5"
      >
        {t.players.assign.entry}
      </button>
    );
  }
  if (state.status === "pending") return null;
  return (
    // It takes the width of the name's line and never sets it, so the account's name gives way
    // rather than push the emblem off the header's line
    <p className="flex w-0 min-w-full items-center text-sm text-muted">
      <span className="shrink-0 pr-1">{t.players.assign.account}</span>
      <AccountName assignment={state.assignment} />
    </p>
  );
}

/**
 * At the top of a record's page while its account has not confirmed: the account's name and code,
 * that it waits, and 撤回, which acts at once. A failure says so under the row.
 */
export function WaitingRow({ assignment }: { assignment: SpaceAssignment }) {
  const withdraw = useWithdrawAssignment();
  const result = withdraw.data;
  // 需要联网 goes once the connection is back
  useOnlineAgain(() => {
    if (withdraw.data === "offline") withdraw.reset();
  });
  const failure = withdraw.isError
    ? t.players.assign.withdrawFailed
    : result === "offline"
      ? t.players.assign.offline
      : result === undefined || result === "withdrawn" || result === "changed"
        ? undefined
        : t.players.assign.withdrawFailed;

  return (
    <section
      aria-busy={withdraw.isPending || undefined}
      className="mb-3 rounded-xl border border-line bg-surface"
    >
      <div
        className={cn(
          "flex min-h-11 items-center gap-3 py-1.5 pr-2 pl-4 transition-opacity duration-200",
          withdraw.isPending && "opacity-60",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 text-sm">
            <AccountName assignment={assignment} />
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <span className="size-2 shrink-0 rounded-full bg-highlight" aria-hidden />
            {t.players.assign.waiting}
          </p>
        </div>
        <button
          type="button"
          disabled={withdraw.isPending}
          onClick={() => withdraw.mutate(assignment.id)}
          className="min-h-11 min-w-11 shrink-0 px-2 text-sm font-medium text-highlight"
        >
          {t.players.assign.withdraw}
        </button>
      </div>
      {failure !== undefined && (
        <p role="alert" className="px-4 pb-3 text-sm text-highlight">
          {failure}
        </p>
      )}
    </section>
  );
}
