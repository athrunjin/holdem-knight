/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextMenu, type TextMenuOption } from "./TextMenu";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(cleanup);

const remove = vi.fn();
const add = vi.fn();
const OPTIONS: readonly TextMenuOption<string>[] = [
  { value: "a", label: "first" },
  { value: "b", label: "second", disabled: true },
  { value: "c", label: "third", actions: [{ label: "delete", icon: "x", onSelect: remove }] },
  { value: "d", label: "fourth" },
];

function Menu({ floating = false, footer = false }: { floating?: boolean; footer?: boolean }) {
  const [value, setValue] = useState("a");
  return (
    <>
      <TextMenu
        label="pick"
        options={OPTIONS}
        value={value}
        onChange={setValue}
        floating={floating}
        {...(footer && { footer: { label: "add", icon: "+", onSelect: add } })}
      />
      <a href="#elsewhere">behind</a>
    </>
  );
}

const line = () => screen.getByRole("button", { name: /^pick/ });
const focused = () => document.activeElement?.textContent;
const press = (key: string) => {
  const target = document.activeElement ?? document.body;
  return fireEvent.keyDown(target, { key });
};

describe("TextMenu by keyboard", () => {
  it.each([false, true])("opens on the choice in force (floating: %s)", (floating) => {
    render(<Menu floating={floating} />);
    line().focus();
    fireEvent.click(line());
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "first" }));
  });

  it("opens with an arrow key, without the page scrolling", () => {
    render(<Menu />);
    line().focus();
    expect(press("ArrowDown")).toBe(false);
    expect(focused()).toBe("first");
  });

  it("goes over the options with the arrows, past what cannot be picked, and round the ends", () => {
    render(<Menu footer />);
    line().focus();
    press("ArrowDown");
    const order = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"].map((key) => {
      press(key);
      return focused();
    });
    expect(order).toEqual(["third", "fourth", "+", "first", "+"]);
    press("Home");
    expect(focused()).toBe("first");
    press("End");
    expect(focused()).toBe("+");
  });

  it("reaches what is beside an option with the side arrows", () => {
    render(<Menu />);
    line().focus();
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowRight");
    expect(focused()).toBe("x");
    press("ArrowLeft");
    expect(focused()).toBe("third");
    press("ArrowRight");
    press("ArrowDown");
    expect(focused()).toBe("fourth");
    press("ArrowUp");
    press("ArrowRight");
    press("ArrowUp");
    expect(focused()).toBe("first");
  });

  it("gives focus back to the line after a pick", () => {
    render(<Menu />);
    line().focus();
    press("ArrowDown");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "fourth" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(line());
    expect(line().textContent).toBe("fourth");
  });

  it("gives focus back on Escape, which goes no further than the open list", () => {
    const outer = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands in for a dialog or a panel round the line
      <div onKeyDown={outer}>
        <Menu />
      </div>,
    );
    line().focus();
    fireEvent.click(line());
    // Kept from the dialog the line may be in, which would close as well
    expect(press("Escape")).toBe(false);
    expect(outer).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(line());
    press("Escape");
    expect(outer).toHaveBeenCalledOnce();
  });

  it("closes once focus goes on to something else, and leaves it there", () => {
    render(<Menu />);
    line().focus();
    press("ArrowDown");
    const behind = screen.getByRole("link", { name: "behind" });
    fireEvent.focusOut(document.activeElement as Element, { relatedTarget: behind });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("stays open where a tap in it puts focus on what it is in, as in Safari", () => {
    render(
      <section tabIndex={-1} aria-label="around">
        <Menu />
      </section>,
    );
    line().focus();
    press("ArrowDown");
    const around = screen.getByRole("region", { name: "around" });
    fireEvent.focusOut(document.activeElement as Element, { relatedTarget: around });
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});

describe("a floating TextMenu", () => {
  /** Opens the list from a line whose bottom is at `lineBottom`, on an 852px phone screen. */
  function openAt(lineBottom: number) {
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(852);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, lineBottom - 44, 120, 44),
    );
    render(<Menu floating />);
    fireEvent.click(line());
    return screen.getByRole("menu");
  }

  afterEach(() => vi.restoreAllMocks());

  it("hangs under its line where there is room", () => {
    expect(openAt(300).style.top).toBe("300px");
  });

  it("opens upward, ending at its line, where it would run under the bottom navigation", () => {
    expect(openAt(700).style.top).toBe(`${700 - 44 - 200}px`);
  });
});
