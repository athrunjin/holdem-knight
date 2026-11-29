/** @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useHeldAtMost } from "./held-at-most";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a page held for a read", () => {
  it("waits while the read does, no longer than the bound", () => {
    const { result, rerender } = renderHook(({ waiting }) => useHeldAtMost(waiting, 1000), {
      initialProps: { waiting: true },
    });
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(999));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(false);
    // Still not read: the page shows all the same
    rerender({ waiting: true });
    expect(result.current).toBe(false);
  });

  it("lets go as soon as the read answers", () => {
    const { result, rerender } = renderHook(({ waiting }) => useHeldAtMost(waiting, 1000), {
      initialProps: { waiting: true },
    });
    act(() => vi.advanceTimersByTime(200));
    rerender({ waiting: false });
    expect(result.current).toBe(false);
  });

  it("is not held at all for nothing to wait on", () => {
    const { result } = renderHook(() => useHeldAtMost(false, 1000));
    expect(result.current).toBe(false);
  });
});
