import { Link, Outlet, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SyncViewContext, useSyncViewSource } from "@/components/account/SyncRow";
import { BrandMark } from "@/components/BrandMark";
import { CallTimeFloat } from "@/components/call-time/CallTimeFloat";
import { t } from "@/i18n";
import { cn } from "@/lib/cn";
import { isPlayedFromGames } from "@/lib/played-games";
import { AppUpdateContext, useAppUpdateSource } from "./app-update";
import { BooksGate } from "./BooksGate";
import { NAV_ITEMS } from "./nav-items";
import { UpdatePrompt } from "./UpdatePrompt";
import { WhatsNewOnLoad } from "./WhatsNewOnLoad";

const linkBase =
  "flex flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium text-muted transition-colors";
const linkActive = "text-text [&_svg]:text-highlight";

/** The start button sits in the middle of the navigation, with the same number of tabs on each side. */
const HALF = NAV_ITEMS.length / 2;

/**
 * Starts a game: the mark on a round badge, with its label on the tabs' line. On a phone the
 * badge rises 8px over the bar, which the bars resting on the navigation leave clear.
 */
function StartGameLink({ className }: { className?: string }) {
  return (
    <Link to="/games/new" className={cn(linkBase, "group text-text", className)}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-felt-700 transition-transform group-active:scale-95">
        <BrandMark className="w-5.5" />
      </span>
      {t.shell.nav.start}
    </Link>
  );
}

export function AppShell() {
  // Signed in, records of the account's books on this device wait to be sent (ADR 0054). Worked
  // out once here, so the dot and every page that tells it read one state
  const sync = useSyncViewSource();
  const unsent = sync !== undefined && sync.state !== "sent";
  // The one service worker registration, read by the toast and the settings' 版本更新 row
  const update = useAppUpdateSource();

  // Game details live under /games but still count as the Games tab
  const inGame = useLocation({ select: (location) => location.pathname.startsWith("/games") });
  // Another host's game opened from 牌局 lives under /me but counts as the Games tab too
  const fromGames = useLocation({
    select: (location) => isPlayedFromGames(location.pathname, location.search),
  });

  // Setting up, playing or settling a game: no second game is started from there, and the tabs
  // share the navigation among themselves.
  const withStart = (items: ReactNode[], className: string) =>
    inGame ? items : items.toSpliced(HALF, 0, <StartGameLink key="start" className={className} />);

  const tabs = (className: string) =>
    NAV_ITEMS.map(({ to, label, icon: Icon }) => (
      <Link
        key={to}
        to={to}
        className={cn(linkBase, className, to === "/" && (inGame || fromGames) && linkActive)}
        {...(to === "/" && fromGames && { "aria-current": "page" as const })}
        activeProps={{ className: linkActive, "aria-current": "page" }}
        // 我的 is lit for its own page alone while a page under it counts as the Games tab
        activeOptions={{ exact: to === "/" || (to === "/me" && fromGames) }}
      >
        <span className="relative size-6 shrink-0">
          <Icon className="size-6" strokeWidth={1.75} aria-hidden />
          {/* On the icon's top-right corner, ringed off it; it takes no space and is no target */}
          {to === "/me" && unsent && (
            <span
              aria-hidden
              className="absolute -top-1.25 -right-1.25 size-2.5 animate-appear rounded-full border-2 border-surface bg-highlight"
            />
          )}
        </span>
        <span>
          {t.shell.nav[label]}
          {to === "/me" && unsent && <span className="sr-only">{t.shell.nav.unsent}</span>}
        </span>
      </Link>
    ));

  return (
    <SyncViewContext value={sync}>
      <AppUpdateContext value={update}>
        <div className="min-h-dvh md:grid md:grid-cols-[96px_1fr]">
          {/* Tablet and up: side navigation */}
          <nav
            aria-label={t.shell.nav.label}
            className="sticky top-0 hidden h-dvh flex-col items-center gap-2 border-r border-line bg-surface pt-[max(1rem,env(safe-area-inset-top))] md:flex"
          >
            <img src="/favicon.svg" alt="" className="mb-4 size-10" />
            {withStart(tabs("size-18 hover:bg-bg"), "size-18 hover:bg-bg")}
          </nav>

          {/* Focus can rest on it, as where the refusal alert hands it on when it closes */}
          <main
            tabIndex={-1}
            className="min-w-0 outline-none pt-[env(safe-area-inset-top)] pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-8"
          >
            <BooksGate>
              <Outlet />
            </BooksGate>
          </main>

          {/* Phone: bottom navigation */}
          <nav
            aria-label={t.shell.nav.label}
            className={cn(
              "fixed inset-x-0 bottom-0 z-10 grid border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden",
              inGame ? "grid-cols-4" : "grid-cols-5",
            )}
          >
            {withStart(tabs("h-16"), "h-16 justify-end gap-0.5 pb-2.5")}
          </nav>

          <CallTimeFloat />
          <UpdatePrompt />
          <WhatsNewOnLoad />
        </div>
      </AppUpdateContext>
    </SyncViewContext>
  );
}
