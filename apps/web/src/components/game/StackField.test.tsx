/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { breakable } from "@/lib/chips";
import { StackField } from "./StackField";

afterEach(cleanup);

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "chips" });
/** The stack as drawn over the field, which can take two lines where a field cannot. */
const drawn = () => field().parentElement?.querySelector("span") ?? null;

describe("StackField", () => {
  it("draws a stack so that seven digits can take two lines", () => {
    render(<StackField chips={1200000} label="chips" onCommit={() => {}} />);
    expect(drawn()?.textContent).toBe(breakable("1,200,000"));
    // Read once, from the field
    expect(drawn()?.getAttribute("aria-hidden")).toBe("true");
    expect(field().value).toBe("1,200,000");
  });

  it("shows only what is typed while it is typed", () => {
    const onCommit = vi.fn();
    render(<StackField chips={1200000} label="chips" onCommit={onCommit} />);
    fireEvent.focus(field());
    expect(drawn()).toBeNull();
    expect(field().value).toBe("1200000");

    fireEvent.change(field(), { target: { value: "1350000" } });
    expect(drawn()).toBeNull();
    fireEvent.blur(field());
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(1350000);
  });

  it("goes back to the stack it had on Escape", () => {
    const onCommit = vi.fn();
    render(<StackField chips={1200000} label="chips" onCommit={onCommit} />);
    field().focus();
    fireEvent.change(field(), { target: { value: "5" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(drawn()?.textContent).toBe(breakable("1,200,000"));
  });
});
