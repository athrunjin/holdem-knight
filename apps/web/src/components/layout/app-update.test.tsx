/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHECK_LIMIT, CHECK_MOMENT, RETURN_GAP } from "@/lib/app-update";
import { type AppUpdate, type CheckAnswer, useAppUpdateSource, useUpdateCheck } from "./app-update";

// The registration the plugin hands over, and whether it says a refresh waits
const plugin = vi.hoisted(() => ({
  registration: undefined as unknown,
  needRefresh: false,
}));

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: (options?: { onRegisteredSW?: (url: string, registration: unknown) => void }) => {
    if (plugin.registration) {
      const registered = plugin.registration;
      queueMicrotask(() => options?.onRegisteredSW?.("/sw.js", registered));
    }
    return {
      needRefresh: [plugin.needRefresh, () => {}],
      offlineReady: [false, () => {}],
      updateServiceWorker: async () => {},
    };
  },
}));

/** An update state whose check answers when the test says */
function fakeUpdate(changes: Partial<AppUpdate> = {}) {
  let answer: (found: CheckAnswer) => void = () => {};
  let fail: () => void = () => {};
  const update: AppUpdate = {
    needRefresh: false,
    toastHidden: false,
    hideToast: () => {},
    refresh: () => {},
    check: vi.fn(
      () =>
        new Promise<CheckAnswer>((resolve, reject) => {
          answer = resolve;
          fail = () => reject(new Error("failed"));
        }),
    ),
    ...changes,
  };
  return { update, answer: (found: CheckAnswer) => answer(found), fail: () => fail() };
}

/** A service worker being installed, whose state the test moves on */
function fakeWorker() {
  const target = new EventTarget();
  let state: ServiceWorkerState = "installing";
  Object.defineProperty(target, "state", { get: () => state });
  return {
    worker: target as ServiceWorker,
    become(next: ServiceWorkerState) {
      state = next;
      target.dispatchEvent(new Event("statechange"));
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  plugin.registration = undefined;
  plugin.needRefresh = false;
});

describe("the Updates row's check", () => {
  it("starts idle, with nothing said", () => {
    const { update } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    expect(result.current.state).toBe("idle");
  });

  it("says it is checking only once the check has run 600ms", async () => {
    const { update, answer } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    expect(result.current.state).toBe("checking");
    expect(result.current.shown).toBe(false);
    act(() => vi.advanceTimersByTime(CHECK_MOMENT - 1));
    expect(result.current.shown).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.shown).toBe(true);
    await act(async () => answer({ found: "none" }));
    expect(result.current.state).toBe("latest");
  });

  it("goes straight to its answer when it ends sooner", async () => {
    const { update, answer } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    act(() => vi.advanceTimersByTime(200));
    await act(async () => answer({ found: "none" }));
    expect(result.current.state).toBe("latest");
    expect(result.current.shown).toBe(true);
  });

  it("asks once while a check runs", () => {
    const { update } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    act(() => result.current.check());
    expect(update.check).toHaveBeenCalledTimes(1);
  });

  it("has failed when the asking fails", async () => {
    const { update, fail } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    await act(async () => fail());
    expect(result.current.state).toBe("failed");
  });

  it("has failed with no answer in 10s, and a late answer changes nothing", async () => {
    const { update, answer } = fakeUpdate();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    act(() => vi.advanceTimersByTime(CHECK_LIMIT - 1));
    expect(result.current.state).toBe("checking");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.state).toBe("failed");
    await act(async () => answer({ found: "none" }));
    expect(result.current.state).toBe("failed");
  });

  it("waits for the shared state where a version is being installed", async () => {
    const { update, answer } = fakeUpdate();
    const { result, rerender } = renderHook(
      ({ current }: { current: AppUpdate }) => useUpdateCheck(current, true),
      { initialProps: { current: update } },
    );
    act(() => result.current.check());
    await act(async () => answer({ found: "waiting" }));
    expect(result.current.state).toBe("checking");
    rerender({ current: { ...update, needRefresh: true } });
    expect(result.current.state).toBe("available");
  });

  it("follows a version being installed past 10s until it waits", async () => {
    const { update, answer } = fakeUpdate();
    const worker = fakeWorker();
    const { result, rerender } = renderHook(
      ({ current }: { current: AppUpdate }) => useUpdateCheck(current, true),
      { initialProps: { current: update } },
    );
    act(() => result.current.check());
    act(() => vi.advanceTimersByTime(1_000));
    await act(async () => answer({ found: "installing", worker: worker.worker }));
    act(() => vi.advanceTimersByTime(CHECK_LIMIT * 3));
    expect(result.current.state).toBe("checking");
    expect(result.current.shown).toBe(true);
    act(() => worker.become("installed"));
    expect(result.current.state).toBe("checking");
    rerender({ current: { ...update, needRefresh: true } });
    expect(result.current.state).toBe("available");
  });

  it("has failed where the install of the version found is given up", async () => {
    const { update, answer } = fakeUpdate();
    const worker = fakeWorker();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    await act(async () => answer({ found: "installing", worker: worker.worker }));
    act(() => vi.advanceTimersByTime(CHECK_LIMIT + 5_000));
    expect(result.current.state).toBe("checking");
    act(() => worker.become("redundant"));
    expect(result.current.state).toBe("failed");
  });

  it("is up to date where the version found activates at once, with nothing to refresh", async () => {
    const { update, answer } = fakeUpdate();
    const worker = fakeWorker();
    const { result } = renderHook(() => useUpdateCheck(update, true));
    act(() => result.current.check());
    await act(async () => answer({ found: "installing", worker: worker.worker }));
    act(() => worker.become("activating"));
    expect(result.current.state).toBe("checking");
    act(() => worker.become("activated"));
    expect(result.current.state).toBe("latest");
  });

  it("says a new version whenever the shared state has one", () => {
    const { update } = fakeUpdate({ needRefresh: true, toastHidden: true });
    const { result } = renderHook(() => useUpdateCheck(update, true));
    expect(result.current.state).toBe("available");
  });

  it("needs a connection offline, before a check and during one", async () => {
    const { update, answer } = fakeUpdate();
    const { result, rerender } = renderHook(
      ({ online }: { online: boolean }) => useUpdateCheck(update, online),
      { initialProps: { online: false } },
    );
    expect(result.current.state).toBe("offline");
    act(() => result.current.check());
    expect(update.check).not.toHaveBeenCalled();

    rerender({ online: true });
    act(() => result.current.check());
    rerender({ online: false });
    expect(result.current.state).toBe("offline");
    await act(async () => answer({ found: "none" }));
    expect(result.current.state).toBe("offline");
    rerender({ online: true });
    expect(result.current.state).toBe("idle");
  });

  it("stays up to date offline once it has said so", async () => {
    const { update, answer } = fakeUpdate();
    const { result, rerender } = renderHook(
      ({ online }: { online: boolean }) => useUpdateCheck(update, online),
      { initialProps: { online: true } },
    );
    act(() => result.current.check());
    await act(async () => answer({ found: "none" }));
    rerender({ online: false });
    expect(result.current.state).toBe("latest");
  });
});

describe("the check when the app comes back", () => {
  function fakeRegistration() {
    return {
      update: vi.fn(async () => {}),
      installing: null,
      waiting: null,
    };
  }

  async function comeBack() {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  }

  it("asks at most once every ten minutes", async () => {
    const registration = fakeRegistration();
    plugin.registration = registration;
    vi.setSystemTime(1_800_000_000_000);
    renderHook(() => useAppUpdateSource());
    await act(async () => {});

    await comeBack();
    expect(registration.update).toHaveBeenCalledTimes(1);

    vi.setSystemTime(1_800_000_000_000 + RETURN_GAP - 1);
    await comeBack();
    expect(registration.update).toHaveBeenCalledTimes(1);

    vi.setSystemTime(1_800_000_000_000 + RETURN_GAP);
    await comeBack();
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it("counts a check from the row toward the ten minutes", async () => {
    const registration = fakeRegistration();
    plugin.registration = registration;
    vi.setSystemTime(1_800_000_000_000);
    const { result } = renderHook(() => useAppUpdateSource());
    await act(async () => {});

    await act(async () => {
      await result.current.check();
    });
    vi.setSystemTime(1_800_000_000_000 + 60_000);
    await comeBack();
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it("does not ask while the app is hidden", async () => {
    const registration = fakeRegistration();
    plugin.registration = registration;
    renderHook(() => useAppUpdateSource());
    await act(async () => {});
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(registration.update).not.toHaveBeenCalled();
  });

  it("finds a version being installed or waiting, and none where there is neither", async () => {
    const registration = { ...fakeRegistration(), waiting: {} };
    plugin.registration = registration;
    const { result } = renderHook(() => useAppUpdateSource());
    await act(async () => {});
    await expect(result.current.check()).resolves.toEqual({ found: "waiting" });

    cleanup();
    plugin.registration = fakeRegistration();
    const second = renderHook(() => useAppUpdateSource());
    await act(async () => {});
    await expect(second.result.current.check()).resolves.toEqual({ found: "none" });
  });

  it("cannot check with no registration", async () => {
    const { result } = renderHook(() => useAppUpdateSource());
    await expect(result.current.check()).rejects.toThrow();
  });
});
