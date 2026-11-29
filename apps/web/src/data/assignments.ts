/**
 * A record assigned to an account by its code (ADR 0056). A host assigns one of their records to
 * an account, the account confirms, and either side can end it.
 *
 * Assignments are read and changed online only, through the database's functions. They are no
 * part of the books: not in the `Repository`, not on the device and not in a backup, so a read
 * that fails never stops the books opening, and the pages then show nothing of an assignment.
 */
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { booksInUse, useBooks } from ".";
import { FRESH_MS } from "./query-client";
import { useSession } from "./session";
import { supabase } from "./supabase";
import { isOnline, OnlineOnlyError } from "./sync";

/**
 * Why a call did not get an answer: no connection, no project to call or its functions not there
 * (a build that cannot sign in, a database without the migration), or anything else.
 */
export type CallFailure = "offline" | "network" | "unavailable" | "unknown";

/** How an account found by its code stands to the host's space. */
export type AccountState = "own" | "pending" | "linked" | "available";

/** The account a code belongs to, as the host may see it. */
export interface FoundAccount {
  readonly displayName: string;
  readonly state: AccountState;
  /** The record it has in the space already, where it is `pending` or `linked` */
  readonly playerId?: string;
}

export type LookupResult =
  | { readonly status: "found"; readonly account: FoundAccount }
  | { readonly status: "none" }
  | { readonly status: CallFailure };

/** What assigning a record came to: assigned, refused for a reason, or no answer. */
export type AssignStatus =
  | "assigned"
  /** The host's space is being deleted */
  | "closed"
  | "own-record"
  | "no-record"
  | "no-account"
  | "own"
  | "record-taken"
  | "account-taken"
  /** Records on the device could not all be sent first, so the record may not be there */
  | "unsent"
  | CallFailure;

export interface AssignResult {
  readonly status: AssignStatus;
  /** How many records are still to send, where they are `unsent` */
  readonly unsent?: number;
}

export type WithdrawStatus = "withdrawn" | "changed" | CallFailure;
export type CancelStatus = "cancelled" | "changed" | CallFailure;
export type ConfirmStatus = "confirmed" | "gone" | CallFailure;
export type DeclineStatus = "declined" | "gone" | CallFailure;
export type LeaveStatus = "left" | "gone" | CallFailure;

/** An assignment of the host's space, with the account's name and code as they are now. */
export interface SpaceAssignment {
  /** What withdrawing or cancelling names it by, so a page read before a reassignment ends nothing else */
  readonly id: string;
  readonly playerId: string;
  readonly status: "pending" | "confirmed";
  readonly displayName: string;
  readonly code: string;
  readonly assignedAt: string;
  readonly confirmedAt?: string;
}

/** An assignment addressed to the signed-in account, with what it may know of the record. */
export interface MyAssignment {
  readonly id: string;
  readonly spaceId: string;
  readonly status: "pending" | "confirmed";
  /** The name the space's owner shows now */
  readonly hostName: string;
  readonly recordName: string;
  readonly recordNumber?: number;
  /** How many settled games the record played in the space */
  readonly games: number;
  /** The first and last day of those games, as `2026-11-21`; missing with none */
  readonly firstDay?: string;
  readonly lastDay?: string;
  readonly assignedAt: string;
  readonly confirmedAt?: string;
}

/** An error from the project, as the client reports it. */
interface CallError {
  readonly code?: string;
}

/**
 * The failure behind an answer with an error. A function the project does not have (PostgREST's
 * `PGRST202`, with 404) is a database the migration has not reached: nothing to show, as where
 * the app cannot sign in.
 */
export function failureOf(error: CallError, status: number): CallFailure {
  if (status === 0) return "network";
  if (error.code === "PGRST202" || status === 404) return "unavailable";
  return "unknown";
}

type Answer<T> = { readonly data: T } | { readonly failure: CallFailure };

/** Calls one of the database's functions, online only. */
async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<Answer<T>> {
  if (!supabase) return { failure: "unavailable" };
  if (!isOnline()) return { failure: "offline" };
  try {
    const { data, error, status } = await supabase.rpc(fn, args);
    if (error) return { failure: failureOf(error, status) };
    return { data: data as T };
  } catch {
    // The request never got through
    return { failure: "network" };
  }
}

/** A function's outcome, where it is one of those it may give. */
async function outcome<S extends string>(
  fn: string,
  args: Record<string, unknown>,
  outcomes: readonly S[],
): Promise<S | CallFailure> {
  const answer = await call<unknown>(fn, args);
  if ("failure" in answer) return answer.failure;
  const found = outcomes.find((known) => known === answer.data);
  return found ?? "unknown";
}

/** The space of the account's books in use, where they are an account's. */
function spaceInUse(): string | undefined {
  const books = booksInUse();
  return books.mode === "account" ? books.organizerId : undefined;
}

const ACCOUNT_STATES: readonly AccountState[] = ["own", "pending", "linked", "available"];

/** Finds the account with this code (already parsed), for the host of the books in use. */
export async function lookupAccount(code: string): Promise<LookupResult> {
  const space = spaceInUse();
  if (!space) return { status: "unavailable" };
  const answer = await call<
    readonly { display_name: string; state: string; player_id: string | null }[]
  >("account_by_code", { space, code });
  if ("failure" in answer) return { status: answer.failure };
  const found = answer.data[0];
  if (!found) return { status: "none" };
  const state = ACCOUNT_STATES.find((known) => known === found.state);
  if (!state) return { status: "unknown" };
  return {
    status: "found",
    account: {
      displayName: found.display_name,
      state,
      ...(found.player_id !== null && { playerId: found.player_id }),
    },
  };
}

const ASSIGN_OUTCOMES = [
  "assigned",
  "closed",
  "own-record",
  "no-record",
  "no-account",
  "own",
  "record-taken",
  "account-taken",
] as const;

/**
 * Assigns a record of the books in use to the account with this code. It runs as a step that has
 * to reach the account (ADR 0054): what waits on the device is sent and the books read again
 * first, so a record made on the device is on the server when it is assigned. Offline, or with
 * records left unsent, nothing is called.
 */
export async function assignRecord(playerId: string, code: string): Promise<AssignResult> {
  // The books as they are at the tap: a sign-out on the way fails rather than lands elsewhere
  const { mode, organizerId: space, sync } = booksInUse();
  if (!supabase || mode !== "account" || !sync) return { status: "unavailable" };
  if (!isOnline()) return { status: "offline" };
  try {
    const status = await sync.online(() =>
      outcome("assign_record", { space, record: playerId, code }, ASSIGN_OUTCOMES),
    );
    return { status };
  } catch (error) {
    if (error instanceof OnlineOnlyError) {
      return error.reason === "unsent"
        ? { status: "unsent", unsent: error.unsent }
        : { status: "offline" };
    }
    return { status: "network" };
  }
}

/**
 * The host withdraws a request the account has not confirmed, named by the ID the page read:
 * `changed` where it is not waiting any more, as after a reassignment from another device.
 */
export async function withdrawAssignment(assignmentId: string): Promise<WithdrawStatus> {
  const space = spaceInUse();
  if (!space) return "unavailable";
  return outcome("withdraw_assignment", { space, assignment: assignmentId }, [
    "withdrawn",
    "changed",
  ] as const);
}

/**
 * The host cancels a confirmed assignment, named by the ID the page read: the account reads the
 * record no more. `changed` where it is not that assignment any more.
 */
export async function cancelAssignment(assignmentId: string): Promise<CancelStatus> {
  const space = spaceInUse();
  if (!space) return "unavailable";
  return outcome("cancel_assignment", { space, assignment: assignmentId }, [
    "cancelled",
    "changed",
  ] as const);
}

/** The account confirms a request addressed to it. */
export const confirmAssignment = (id: string): Promise<ConfirmStatus> =>
  outcome("confirm_assignment", { assignment: id }, ["confirmed", "gone"] as const);

/** The account declines a request addressed to it. */
export const declineAssignment = (id: string): Promise<DeclineStatus> =>
  outcome("decline_assignment", { assignment: id }, ["declined", "gone"] as const);

/** The account leaves a record it confirmed. */
export const leaveRecord = (id: string): Promise<LeaveStatus> =>
  outcome("leave_record", { assignment: id }, ["left", "gone"] as const);

/** Every read of assignments, of a space or an account: what a change refetches. */
export const ASSIGNMENTS_KEY = ["assignments"] as const;

export const spaceAssignmentsKey = (space: string) => ["assignments", "space", space] as const;
export const myAssignmentsKey = (userId: string) => ["assignments", "mine", userId] as const;

/**
 * What a read of assignments gives where it got no answer: what it had already, or `null` where it
 * had nothing, meaning not known. A read never fails, so a page shows nothing new of the
 * assignments, and the alert that the books could not be read never counts them.
 */
export const known = <T>(client: QueryClient, key: readonly unknown[]): T | null =>
  client.getQueryData<T | null>(key) ?? null;

/**
 * A read that knows nothing is never taken as current, so it is read again on the next mount and
 * once the connection is back; what was read is kept as long as the app's other reads.
 */
export const freshUnlessUnknown = (query: { readonly state: { readonly data: unknown } }) =>
  query.state.data === null ? 0 : FRESH_MS;

const statusOf = (status: string): "pending" | "confirmed" =>
  status === "confirmed" ? "confirmed" : "pending";

export const spaceAssignmentsQuery = (space: string) =>
  queryOptions({
    queryKey: spaceAssignmentsKey(space),
    staleTime: freshUnlessUnknown,
    queryFn: async ({ client, queryKey }): Promise<readonly SpaceAssignment[] | null> => {
      const answer = await call<
        readonly {
          id: string;
          player_id: string;
          status: string;
          display_name: string;
          code: string;
          assigned_at: string;
          confirmed_at: string | null;
        }[]
      >("space_assignments", { space });
      if ("failure" in answer) return known(client, queryKey);
      return answer.data.map((row) => ({
        id: row.id,
        playerId: row.player_id,
        status: statusOf(row.status),
        displayName: row.display_name,
        code: row.code,
        assignedAt: row.assigned_at,
        ...(row.confirmed_at !== null && { confirmedAt: row.confirmed_at }),
      }));
    },
  });

export const myAssignmentsQuery = (userId: string) =>
  queryOptions({
    queryKey: myAssignmentsKey(userId),
    staleTime: freshUnlessUnknown,
    queryFn: async ({ client, queryKey }): Promise<readonly MyAssignment[] | null> => {
      const answer =
        await call<
          readonly {
            id: string;
            organizer_id: string;
            status: string;
            host_name: string;
            record_name: string;
            record_number: number | null;
            games: number;
            first_day: string | null;
            last_day: string | null;
            assigned_at: string;
            confirmed_at: string | null;
          }[]
        >("my_assignments");
      if ("failure" in answer) return known(client, queryKey);
      return answer.data.map((row) => ({
        id: row.id,
        spaceId: row.organizer_id,
        status: statusOf(row.status),
        hostName: row.host_name,
        recordName: row.record_name,
        ...(row.record_number !== null && { recordNumber: row.record_number }),
        games: row.games,
        ...(row.first_day !== null && { firstDay: row.first_day }),
        ...(row.last_day !== null && { lastDay: row.last_day }),
        assignedAt: row.assigned_at,
        ...(row.confirmed_at !== null && { confirmedAt: row.confirmed_at }),
      }));
    },
  });

/**
 * Assignment reads answer at once, also offline, where they keep what they had (`known`); they are
 * read again when the connection is back.
 */
export const READ = { retry: false, networkMode: "always", refetchOnReconnect: true } as const;

/**
 * The assignments of the space whose books are in use, where they are an account's; for a guest,
 * or where the app cannot sign in, the query does not run. `null` is not known.
 */
export function useSpaceAssignments() {
  const books = useBooks();
  const space = books.status === "open" && books.mode === "account" ? spaceInUse() : undefined;
  return useQuery({
    ...spaceAssignmentsQuery(space ?? ""),
    ...READ,
    enabled: supabase !== null && space !== undefined,
  });
}

/**
 * The assignments addressed to the signed-in account; for no account, the query does not run.
 * `null` is not known.
 */
export function useMyAssignments() {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : undefined;
  return useQuery({
    ...myAssignmentsQuery(userId ?? ""),
    ...READ,
    enabled: supabase !== null && userId !== undefined,
  });
}

/** Reads every assignment again, of the space and of the account, as after any change. */
export const refetchAssignments = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: ASSIGNMENTS_KEY });

/**
 * A change to an assignment, with the reads refetched once it is done. A page that lets a row
 * leave first can pass `refetch: false` and call `refetchAssignments` itself when it has.
 */
function useAssignmentChange<A, R>(change: (args: A) => Promise<R>, refetch = true) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    // Each change says itself when there is no connection, rather than wait for one
    networkMode: "always",
    onSettled: () => (refetch ? refetchAssignments(queryClient) : undefined),
  });
}

export const useAssignRecord = () =>
  useAssignmentChange(({ playerId, code }: { playerId: string; code: string }) =>
    assignRecord(playerId, code),
  );
export const useWithdrawAssignment = () => useAssignmentChange(withdrawAssignment);
export const useCancelAssignment = (options: { refetch?: boolean } = {}) =>
  useAssignmentChange(cancelAssignment, options.refetch);
export const useConfirmAssignment = (options: { refetch?: boolean } = {}) =>
  useAssignmentChange(confirmAssignment, options.refetch);
export const useDeclineAssignment = (options: { refetch?: boolean } = {}) =>
  useAssignmentChange(declineAssignment, options.refetch);
export const useLeaveRecord = (options: { refetch?: boolean } = {}) =>
  useAssignmentChange(leaveRecord, options.refetch);
