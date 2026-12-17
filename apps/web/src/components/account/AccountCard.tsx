import { parseDisplayName } from "@holdem-knight/core";
import { Link } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { InfoButton } from "@/components/InfoButton";
import { TextField } from "@/components/TextField";
import { useAccount, useRenameAccount } from "@/data/session";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { IdentityAvatar, useIdentity } from "./Identity";
import { UnsentStep, useSignOut } from "./SignOutStep";

const cardClass = "rounded-2xl border border-line bg-surface";

const rowClass = "flex min-h-11 items-center justify-between gap-3";

/**
 * An account's code with a button that copies it, for sending to a host to check. The button
 * shows a tick for a moment once it has, and says so where copying is not allowed.
 */
function AccountCode({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const shown = useRef<HTMLSpanElement>(null);

  /** The older way to copy: select the code where it shows and ask the browser to copy that. */
  function copySelection() {
    const selection = window.getSelection();
    if (!shown.current || !selection) return false;
    const range = document.createRange();
    range.selectNodeContents(shown.current);
    selection.removeAllRanges();
    selection.addRange(range);
    const copied = document.execCommand("copy");
    selection.removeAllRanges();
    return copied;
  }

  async function handleCopy() {
    let copied: boolean;
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
    } catch {
      // No clipboard, as on a page not served securely, or the browser refused it
      copied = copySelection();
    }
    setState(copied ? "copied" : "failed");
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <dd className="flex min-w-0 items-center">
      {state !== "idle" && (
        <span role="status" className="mr-2 text-xs text-muted">
          {state === "copied" ? t.me.account.copied : t.me.account.copyFailed}
        </span>
      )}
      <span ref={shown} className="font-medium tabular-nums select-all">
        {code}
      </span>
      <button
        type="button"
        aria-label={t.me.account.copyCode}
        onClick={handleCopy}
        className="-mr-3 grid size-11 shrink-0 place-items-center text-muted"
      >
        {state === "copied" ? (
          <Check className="size-4.5 text-win" aria-hidden />
        ) : (
          <Copy className="size-4.5" aria-hidden />
        )}
      </button>
    </dd>
  );
}
const buttonClass = "min-h-11 rounded-xl border border-line px-4 font-medium disabled:opacity-60";

/**
 * The settings page's account card, signed in: the avatar of the host's own record, the account's
 * name, which can be changed here, and under it the record's number and the address; then its code
 * for others to check it by.
 */
export function AccountCard({ userId, email }: { userId: string; email: string }) {
  const { data: account, isError } = useAccount(userId);
  const rename = useRenameAccount(userId);
  const identity = useIdentity();
  const [editing, setEditing] = useState<string>();
  const [nameIssue, setNameIssue] = useState<string>();
  const ready = identity.status === "ready" ? identity : undefined;
  const name = account?.displayName || ready?.name || " ";

  function handleRename(event: FormEvent) {
    event.preventDefault();
    const shown = parseDisplayName(editing ?? "");
    if (!shown.ok) {
      setNameIssue(t.account.nameIssue[shown.issue]);
      return;
    }
    rename.mutate(shown.value, { onSuccess: () => setEditing(undefined) });
  }

  return (
    <section className={cardClass}>
      {editing === undefined ? (
        <div className="flex min-h-16 items-center gap-2.5 py-2 pl-4">
          <IdentityAvatar name={name} avatar={ready?.avatar} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-6 font-semibold">{name}</p>
            {/* The address gives way before the number does, and the (i) by it before either.
                A div, not a p: the (i) opens its dialog inside this line */}
            <div className="flex min-w-0 items-center text-sm text-muted">
              {ready?.number !== undefined && (
                <span className="shrink-0 tabular-nums">
                  {ready.number}
                  <span aria-hidden className="mx-1.5">
                    ·
                  </span>
                </span>
              )}
              <span className="min-w-0 truncate">{email}</span>
              {/* Right after the line it explains; its 44px target keeps the line's height */}
              <span className="-my-3 shrink-0">
                <InfoButton
                  title={ready?.line ?? t.me.header.synced}
                  text={t.me.account.note}
                  target
                />
              </span>
            </div>
          </div>
          <span className="flex shrink-0 items-center pr-4">
            <button
              type="button"
              disabled={!account}
              onClick={() => {
                setEditing(account?.displayName ?? "");
                setNameIssue(undefined);
                rename.reset();
              }}
              className="min-h-11 min-w-11 shrink-0 text-sm font-medium text-highlight disabled:opacity-60"
            >
              {t.me.account.rename}
            </button>
          </span>
        </div>
      ) : (
        <form onSubmit={handleRename} noValidate className="flex flex-col gap-3 p-4">
          <TextField
            id="display-name"
            label={t.account.name}
            value={editing}
            issue={nameIssue ?? (rename.isError ? t.me.account.renameFailed : undefined)}
            inputMode="text"
            selectOnFocus
            onChange={(next) => {
              setEditing(next);
              setNameIssue(undefined);
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setEditing(undefined)} className={buttonClass}>
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={rename.isPending}
              className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-accent-text disabled:opacity-60"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      <dl className="border-t border-line px-4 text-sm">
        <div className={cn(rowClass, "min-h-12")}>
          <dt className="shrink-0 text-muted">{t.me.account.code}</dt>
          {account ? <AccountCode code={account.code} /> : <dd />}
        </div>
      </dl>
      {isError && (
        <p role="alert" className="border-t border-line px-4 py-3 text-sm text-highlight">
          {t.me.account.unread}
        </p>
      )}
    </section>
  );
}

/**
 * The settings page's account card for a guest: the dashed avatar, 游客 and that the records are on
 * this device, with an (i) by that line. One who can sign in has the row as one link to the
 * sign-in page, the pill saying so; the (i) stands over it as a target of its own.
 */
export function GuestAccountCard() {
  const identity = useIdentity();
  // While the session is read, the card keeps its height so nothing moves when it arrives
  if (identity.status === "loading") return <section className={cn(cardClass, "h-16")} />;
  const { name, line, about, signIn } = identity;

  const block = (
    <>
      <IdentityAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-base leading-6 font-semibold">{name}</span>
          {signIn && (
            <span className="shrink-0 rounded-lg border border-highlight px-1.5 text-xs leading-5 font-medium text-highlight">
              {t.common.signIn}
            </span>
          )}
        </span>
        <span className="truncate text-sm text-muted">{line}</span>
      </span>
    </>
  );
  const blockClass = "flex min-w-0 items-center gap-2.5";

  return (
    <section className={cn(cardClass, "relative flex min-h-16 items-center gap-1 py-2 pl-4")}>
      {signIn ? (
        // The whole card leads to signing in, but for the (i) over it
        <Link
          to="/me/sign-in"
          className={cn(blockClass, "after:absolute after:inset-0 after:rounded-2xl")}
        >
          {block}
        </Link>
      ) : (
        <div className={blockClass}>{block}</div>
      )}
      {/* Moved down to the line it explains, beside the text and not over it */}
      <span className="relative top-3 z-10 -ml-1 shrink-0 pr-1">
        <InfoButton title={line} text={about} target />
      </span>
    </section>
  );
}

/** The way out of the account, as a card of one row; the step for records unsent opens under it. */
export function SignOutCard() {
  const leaving = useSignOut();

  return (
    <section className={cardClass}>
      <button
        type="button"
        disabled={leaving.leaving}
        onClick={leaving.ask}
        className="flex min-h-12 w-full items-center px-4 text-left font-medium disabled:opacity-60"
      >
        {t.common.signOut}
      </button>
      {leaving.unsent !== undefined && (
        <UnsentStep
          unsent={leaving.unsent}
          leaving={leaving.leaving}
          onCancel={leaving.cancel}
          onKeep={leaving.keep}
          className="mx-3 mb-3"
        />
      )}
    </section>
  );
}
