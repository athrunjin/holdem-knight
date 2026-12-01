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
 * What a check found: no new version, one waiting for a refresh, or one still being installed,
 * whose install is followed to its end
 */
export type CheckAnswer =
  | { readonly found: "none" }
  | { readonly found: "waiting" }
  | { readonly found: "installing"; readonly worker: ServiceWorker };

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
   * Asks the registration for a new version. Resolves with what it found; rejects where it cannot
   * ask or the asking fails.
   */
  readonly check: () => Promise<CheckAnswer>;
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
    const answer: CheckAnswer = registration.installing
      ? { found: "installing", worker: registration.installing }
      : registration.waiting
        ? { found: "waiting" }
        : { found: "none" };
    return answer;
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
 * straight to its answer. One whose asking has no answer in 10s has failed; a new version found
 * being installed is followed, with no limit, until it waits (a new version) or its install fails. Offline, before a check or during
 * one, it needs a connection; up to date stays until the page is left.
 */
export function useUpdateCheck(update: AppUpdate, online: boolean) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [startedAt, setStartedAt] = useState(0);
  const [slow, setSlow] = useState(false);
  // A new version the check found still being installed, followed until it waits or fails
  const [installing, setInstalling] = useState<ServiceWorker>();
  // The check whose answer counts: a later one, or going offline, leaves an earlier one unheard
  const current = useRef(0);

  const checking = phase === "checking";

  // Timeouts against the start, never an interval (ADR 0001)
  useEffect(() => {
    if (!checking) return;
    const moment = setTimeout(
      () => setSlow(true),
      Math.max(0, CHECK_MOMENT - (Date.now() - startedAt)),
    );
    return () => clearTimeout(moment);
  }, [checking, startedAt]);

  // The 10s limit is on the asking alone: a new version being downloaded is not a failed check
  useEffect(() => {
    if (!checking || installing) return;
    const limit = setTimeout(
      () => {
        current.current += 1;
        setPhase("failed");
      },
      Math.max(0, CHECK_LIMIT - (Date.now() - startedAt)),
    );
    return () => clearTimeout(limit);
  }, [checking, installing, startedAt]);

  // A version being installed: it is told by the shared state once it waits, and has failed where
  // its install is given up (the worker turns redundant). One that activates at once, as where no
  // worker controls the page yet, replaced nothing and leaves nothing to refresh: up to date.
  // Followed by its events, with no limit
  useEffect(() => {
    if (!checking || !installing) return;
    const id = current.current;
    function follow() {
      if (id !== current.current) return;
      if (installing?.state === "redundant") {
        current.current += 1;
        setPhase("failed");
      } else if (installing?.state === "activated") {
        current.current += 1;
        setPhase("latest");
      }
    }
    follow();
    installing.addEventListener("statechange", follow);
    return () => installing.removeEventListener("statechange", follow);
  }, [checking, installing]);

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
    setInstalling(undefined);
    setPhase("checking");
    update.check().then(
      (answer) => {
        if (id !== current.current) return;
        if (answer.found === "none") setPhase("latest");
        // One being installed is followed; one waiting is told by the shared state
        if (answer.found === "installing") setInstalling(answer.worker);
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
