import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { AccountCard, GuestAccountCard, SignOutCard } from "@/components/account/AccountCard";
import { MyRecords } from "@/components/account/MyRecords";
import { SyncRow } from "@/components/account/SyncRow";
import { UpdateRow, WhatsNewRow } from "@/components/account/UpdateRow";
import { BackupSection } from "@/components/BackupSection";
import { Page } from "@/components/Page";
import { TextMenu } from "@/components/TextMenu";
import { useSession } from "@/data/session";
import { LANGUAGES, type LanguageChoice, languageChoice, setLanguageChoice, t } from "@/i18n";
import { cn } from "@/lib/cn";
import { SOURCE_LICENSE, SOURCE_URL } from "@/lib/source";

export const Route = createFileRoute("/me_/settings")({
  component: SettingsPage,
});

const cardClass = "rounded-2xl border border-line bg-surface";

/**
 * The language of the interface: the device's, or one picked here, which takes effect at once and
 * is kept in this browser. Each language is listed under its own name, so it can be found by
 * someone who cannot read the one in use.
 */
function LanguageRow({ className }: { className?: string | undefined }) {
  const options = [
    { value: "device" as LanguageChoice, label: t.me.language.device },
    ...Object.entries(LANGUAGES).map(([value, { name }]) => ({
      value: value as LanguageChoice,
      label: name,
    })),
  ];

  return (
    <div className={cn("flex min-h-12 items-center justify-between gap-3 px-4", className)}>
      <p className="shrink-0 font-medium">{t.me.language.title}</p>
      <TextMenu
        label={t.me.language.title}
        options={options}
        value={languageChoice}
        onChange={setLanguageChoice}
        align="right"
        className="min-h-11"
      />
    </div>
  );
}

/** A group of rows under its muted heading, 20px under the card over it. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 px-1 text-sm text-muted">{title}</h2>
      <div className={cardClass}>{children}</div>
    </section>
  );
}

/** A row that leads to a page of its own, with a muted chevron at its end. */
function LinkRow({
  to,
  className,
  children,
}: {
  to: "/me/terms" | "/me/privacy";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      search={{ from: "settings" }}
      className={cn("flex min-h-12 items-center justify-between gap-3 px-4 font-medium", className)}
    >
      {children}
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}

/** The row to the app's source, which opens in a new tab: its license at the right, and an arrow out. */
function SourceRow({ className }: { className?: string }) {
  return (
    <a
      href={SOURCE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("flex min-h-12 items-center gap-3 px-4 font-medium", className)}
    >
      <span className="flex-1">{t.me.settings.source}</span>
      <span className="text-sm font-normal text-muted">{SOURCE_LICENSE}</span>
      <ArrowUpRight className="size-4 shrink-0 text-muted" aria-hidden />
    </a>
  );
}

/**
 * What used to be at the foot of 我的, reached from the gear in its header: the account, the data
 * kept and its backups, the language, the terms, the source, updates and what they changed (the version shows
 * under 版本更新), and the way out. The emblem leads back to 我的, whose tab stays lit.
 */
function SettingsPage() {
  const session = useSession();
  const signedIn = session.status === "signed-in";

  return (
    <Page
      title={t.common.settings}
      actions={
        <Link
          to="/me"
          aria-label={t.me.income.back}
          className="grid min-h-11 shrink-0 place-items-center"
        >
          {/* The emblem, as on the settlement page */}
          <img src="/emblem-on-dark.svg" alt="" className="h-12 w-auto" />
        </Link>
      }
    >
      <div className="pb-8">
        {session.status === "signed-in" ? (
          <AccountCard userId={session.userId} email={session.email} />
        ) : (
          <GuestAccountCard />
        )}

        {/* The records hosts assigned to the account, where it has any (ADR 0056) */}
        {signedIn && <MyRecords />}

        <Group title={t.me.settings.data}>
          {signedIn && <SyncRow />}
          <BackupSection account={signedIn} first={!signedIn} />
        </Group>

        {/* The language alone in a card, with no heading: its row says what it is */}
        <section className={cn(cardClass, "mt-5")}>
          <LanguageRow />
        </section>

        <Group title={t.me.settings.about}>
          <LinkRow to="/me/terms">{t.account.terms}</LinkRow>
          <LinkRow to="/me/privacy" className="border-t border-line">
            {t.account.privacy}
          </LinkRow>
          <SourceRow className="border-t border-line" />
          <UpdateRow className="border-t border-line" />
          <WhatsNewRow className="border-t border-line" />
        </Group>

        {signedIn && (
          <div className="mt-5">
            <SignOutCard />
          </div>
        )}
      </div>
    </Page>
  );
}
