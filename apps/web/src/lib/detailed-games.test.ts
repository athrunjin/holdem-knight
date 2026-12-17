/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDetailedGame } from "./detailed-games";

beforeEach(() => localStorage.clear());

const open = (id: string) => renderHook(() => useDetailedGame(id));
const set = (id: string, on: boolean) => {
  const { result, unmount } = open(id);
  act(() => result.current[1](on));
  unmount();
};
const isOn = (id: string) => open(id).result.current[0];

describe("详细模式 of a game's table", () => {
  it("is off to begin with, and as it was left when the table is come back to", () => {
    expect(isOn("a")).toBe(false);
    set("a", true);
    expect(isOn("a")).toBe(true);
    set("a", false);
    expect(isOn("a")).toBe(false);
  });

  it("is kept for each game apart", () => {
    set("a", true);
    set("b", true);
    set("a", false);
    expect([isOn("a"), isOn("b"), isOn("c")]).toEqual([false, true, false]);
  });

  it("is kept for the last 50 games it was turned on in", () => {
    for (let n = 0; n < 51; n++) set(`g${n}`, true);
    expect([isOn("g0"), isOn("g1"), isOn("g50")]).toEqual([false, true, true]);
  });

  it("is off where what was kept cannot be read, and still turns on without storage", () => {
    localStorage.setItem("game.detailed", '{"a":true}');
    expect(isOn("a")).toBe(false);
    localStorage.setItem("game.detailed", "nonsense");
    expect(isOn("a")).toBe(false);
    const refuse = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("no storage");
    });
    const { result } = open("a");
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    refuse.mockRestore();
  });
});
