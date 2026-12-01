import { useRegisterSW } from "virtual:pwa-register/react";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CHECK_LIMIT,
  CHECK_MOMENT,
  dueOnReturn,
  readCheckedAt,
  storeCheckedAt,
} from "@/lib/app-update";

/**
 * The app's one service worker registration and what it says of a new version. The toast and the
 * settings' 版本更新 row both read it, so the row says 有新版本 whenever the toast would.
 */
export interface AppUpdate {
  /** A new version is installed and waits for a refresh */
  readonly needRefresh: boolean;
  /** 稍后 was tapped on the toast: it hides the toast only */
  readonly toastHidden: boolean;
  readonly hideToast: () => void;
  /** Loads the new version */
  readonly refresh: () => void;
  /**
   * Asks the registration for a new version. Resolves `true` where one is being installed or
   * waits, `false` where there is none; rejects where it cannot ask or the asking fails.
   */
  readonly check: () => Promise<boolean>;
}

/**
 * Registers the service worker once for the whole app, for `AppShell` to hand on in
 * `AppUpdateContext`, and asks it for a new version when the app comes back to the screen, at most
 * once every ten minutes. A new version found then shows in the toast; nothing is ever refreshed
 * without a tap.
 */
export function useAppUpdateSource(): AppUpdate {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => {
      if (registered) setRegistration(registered);
    },
  });
  const [toastHidden, setToastHidden] = useState(false);
  // When a check last ran, also where the browser cannot keep it
  const checkedAt = useRef<number | undefined>(undefined);

  const check = useCallback(async () => {
    if (!registration) throw new Error("No service worker is registered");
    const now = Date.now();
    checkedAt.current = now;
    storeCheckedAt(now);
    await registration.update();
    return registration.installing !== null || registration.waiting !== null;
  }, [registration]);

  useEffect(() => {
    if (!registration) return;
    function onReturn() {
      if (document.visibilityState !== "visible") return;
      const last = Math.max(readCheckedAt() ?? 0, checkedAt.current ?? 0) || undefined;
      if (!dueOnReturn(last, Date.now())) return;
      check().catch(() => {
        // Asked again on a later return; a failed check here says nothing
      });
    }
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [registration, check]);

  return useMemo(
    () => ({
      needRefresh,
      toastHidden,
      hideToast: () => setToastHidden(true),
      refresh: () => void updateServiceWorker(true),
      check,
    }),
    [needRefresh, toastHidden, updateServiceWorker, check],
  );
}

const NO_UPDATE: AppUpdate = {
  needRefresh: false,
  toastHidden: false,
  hideToast: () => {},
  refresh: () => {},
  check: () => Promise.reject(new Error("No service worker is registered")),
};

/** The update state `AppShell` works out, for the toast and the settings' row */
export const AppUpdateContext = createContext<AppUpdate>(NO_UPDATE);

export function useAppUpdate(): AppUpdate {
  return use(AppUpdateContext);
}

/** What the 版本更新 row says, from the tap that checks to its answer */
export type UpdateState = "idle" | "checking" | "latest" | "available" | "offline" | "failed";

type Phase = "idle" | "checking" | "latest" | "failed";

/**
 * The 版本更新 row's state: a check asked by a tap, its answer, and a new version whenever the
 * shared state has one. Checking is told only once it has run 600ms; a check that ends sooner goes
 * straight to its answer. One with no answer in 10s has failed. Offline, before a check or during
 * one, it needs a connection; up to date stays until the page is left.
 */
export function useUpdateCheck(update: AppUpdate, online: boolean) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [startedAt, setStartedAt] = useState(0);
  const [slow, setSlow] = useState(false);
  // The check whose answer counts: a later one, or going offline, leaves an earlier one unheard
  const current = useRef(0);

  const checking = phase === "checking";

  // Timeouts against the start, never an interval (ADR 0001)
  useEffect(() => {
    if (!checking) return;
    const elapsed = Date.now() - startedAt;
    const moment = setTimeout(() => setSlow(true), Math.max(0, CHECK_MOMENT - elapsed));
    const limit = setTimeout(
      () => {
        current.current += 1;
        setPhase("failed");
      },
      Math.max(0, CHECK_LIMIT - elapsed),
    );
    return () => {
      clearTimeout(moment);
      clearTimeout(limit);
    };
  }, [checking, startedAt]);

  // Going offline during a check leaves it; a new version found ends it
  useEffect(() => {
    if (checking && (!online || update.needRefresh)) {
      current.current += 1;
      setPhase("idle");
    }
  }, [checking, online, update.needRefresh]);

  const check = useCallback(() => {
    if (checking || !online) return;
    const id = ++current.current;
    setStartedAt(Date.now());
    setSlow(false);
    setPhase("checking");
    update.check().then(
      (found) => {
        // A version being installed is told by the shared state once it waits
        if (id === current.current && !found) setPhase("latest");
      },
      () => {
        if (id === current.current) setPhase("failed");
      },
    );
  }, [checking, online, update]);

  const state: UpdateState = update.needRefresh
    ? "available"
    : !online && phase !== "latest"
      ? "offline"
      : phase;

  return { state, shown: state !== "checking" || slow, check };
}
