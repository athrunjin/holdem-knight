import { type Player, playerNumberText } from "@holdem-knight/core";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { recordLabel } from "@/components/account/StepBack";
import { FormDialog } from "@/components/game/FormDialog";
import {
  type AssignResult,
  type FoundAccount,
  type LookupResult,
  lookupAccount,
  useAssignRecord,
} from "@/data/assignments";
import { usePlayers } from "@/data/players";
import { t } from "@/i18n";
import {
  ACCOUNT_CODE_LENGTH,
  mayBeAccountCode,
  normalizeAccountCode,
  parseAccountCode,
} from "@/lib/account-code";
import { selectOnFocus } from "@/lib/number-input";
import { PlayerAvatar } from "./PlayerAvatar";

const text = t.players.assign;

const numberOf = (player: Pick<Player, "number">) =>
  player.number === undefined ? undefined : playerNumberText(player.number);

/** A line of the message place: an issue, in gold. */
function Issue({ children }: { children: ReactNode }) {
  return <p className="text-sm text-highlight">{children}</p>;
}

/** The account a code found, framed as the waiting row on a record's page. */
function Match({ code, account }: { code: string; account: FoundAccount }) {
  return (
    <div className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface px-4">
      <PlayerAvatar id={code} name={account.displayName} size="md" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{account.displayName}</p>
        <p className="text-xs text-muted tabular-nums">{text.codeLine(code)}</p>
      </div>
    </div>
  );
}

/** What a send that did not assign comes to, in the message place. */
function sentLine(result: AssignResult): string {
  switch (result.status) {
    case "unsent":
      return text.unsent(result.unsent ?? 1);
    case "offline":
      return text.offline;
    case "no-record":
      return text.noRecord;
    case "no-account":
      return text.noAccount;
    case "own":
      return text.ownCode;
    default:
      return text.unavailable;
  }
}

/**
 * Assigns a record to an account by its code (ADR 0056). The code is looked up as soon as it is
 * one, and one place under it holds at most one thing, so nothing moves twice: why it cannot be
 * sent, or the account it found. Only a match can be sent. Sent, the dialog closes and the page
 * shows the request waiting.
 */
export function AssignDialog({
  player,
  games,
  onClose,
}: {
  player: Player;
  /** How many settled games the record played in these books */
  games: number;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const { data: players = [] } = usePlayers();
  const assign = useAssignRecord();
  const code = parseAccountCode(typed);
  const length = normalizeAccountCode(typed).length;
  const lookup = useQuery({
    queryKey: ["account-lookup", code],
    queryFn: (): Promise<LookupResult> =>
      code === undefined ? Promise.resolve({ status: "none" }) : lookupAccount(code),
    enabled: code !== undefined,
    // It says itself when there is no connection
    networkMode: "always",
    retry: false,
    gcTime: 0,
    // Never kept, so an answer of no connection is asked again once the connection is back
    staleTime: 0,
    refetchOnReconnect: true,
    refetchOnWindowFocus: false,
  });

  const found = lookup.isFetching ? undefined : lookup.data;
  const match =
    code !== undefined && found?.status === "found" && found.account.state === "available"
      ? found.account
      : undefined;

  function lookupLine(result: LookupResult): ReactNode {
    switch (result.status) {
      case "found": {
        const { account } = result;
        if (account.state === "own") return <Issue>{text.ownCode}</Issue>;
        if (account.state === "available") {
          return code === undefined ? null : <Match code={code} account={account} />;
        }
        const held = players.find(({ id }) => id === account.playerId);
        return (
          <Issue>
            {held
              ? text.taken(recordLabel(held.name, numberOf(held)), account.state === "pending")
              : text.unavailable}
          </Issue>
        );
      }
      case "none":
        return <Issue>{text.noAccount}</Issue>;
      case "offline":
        return <Issue>{text.offline}</Issue>;
      default:
        return <Issue>{text.unavailable}</Issue>;
    }
  }

  const sent = assign.data;
  const message: ReactNode =
    sent !== undefined && sent.status !== "assigned" && sent.status !== "account-taken" ? (
      <Issue>{sentLine(sent)}</Issue>
    ) : assign.isError ? (
      <Issue>{text.unavailable}</Issue>
    ) : !mayBeAccountCode(typed) ? (
      // Refused as soon as a character no code has is typed, as the hint says
      <Issue>{text.notACode}</Issue>
    ) : length < ACCOUNT_CODE_LENGTH || code === undefined || found === undefined ? null : (
      lookupLine(found)
    );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (code === undefined || !match || assign.isPending) return;
    assign.mutate(
      { playerId: player.id, code },
      {
        onSuccess: ({ status }) => {
          // Assigned, or assigned meanwhile from elsewhere: the page now reads which
          if (status === "assigned" || status === "record-taken") onClose();
          // The account took another record of these books meanwhile: look it up again to say which
          if (status === "account-taken") void lookup.refetch();
        },
      },
    );
  }

  return (
    <FormDialog
      title={text.title(recordLabel(player.name, numberOf(player)))}
      submitLabel={text.send}
      canSubmit={match !== undefined}
      saving={assign.isPending}
      saveFailed={false}
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <div>
        <label htmlFor="account-code" className="mb-1 block text-sm text-muted">
          {text.codeLabel}
        </label>
        <input
          id="account-code"
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          // biome-ignore lint/a11y/noAutofocus: the dialog is opened to type the code
          autoFocus
          value={typed}
          aria-describedby="account-code-note account-code-match"
          onFocus={(event) => selectOnFocus(event.currentTarget)}
          onChange={(event) => {
            setTyped(event.target.value);
            // What a send came to is about the code it was sent with
            if (!assign.isPending) assign.reset();
          }}
          className="min-h-14 w-full rounded-xl border border-line bg-surface px-3 text-2xl tracking-widest uppercase tabular-nums outline-none focus:border-highlight"
        />
        <p id="account-code-note" className="mt-1 text-xs text-muted">
          {text.codeNote}
        </p>
      </div>
      {/* One place for at most one thing, as tall as a match, so nothing moves twice */}
      <div id="account-code-match" aria-live="polite" className="min-h-16">
        {message}
      </div>
      <p className="text-xs text-muted">{text.explain(games)}</p>
    </FormDialog>
  );
}
