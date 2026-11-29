/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

// The bar remembers its panel for the books in use, which are no part of this test
vi.mock("@/data", () => ({ useBooks: () => ({ status: "open", key: "test", mode: "guest" }) }));

const { FilterBar } = await import("./FilterBar");

/** A page with a Host filter (我 with nothing behind it) and the blinds, as 我的's Player face. */
function Page() {
  const [host, setHost] = useState<string>();
  const [blinds, setBlinds] = useState<string>();
  return (
    <FilterBar
      filters={[
        {
          kind: "menu",
          label: "Host",
          anyLabel: "全部",
          value: host,
          values: [
            { value: "me", label: "我", face: "我", disabled: true },
            { value: "space-a", label: "老王", face: "老王" },
          ],
          onChange: setHost,
        },
        {
          kind: "menu",
          label: "盲注",
          value: blinds,
          values: [{ value: "5/10", label: "5 / 10", face: "5 / 10" }],
          onChange: setBlinds,
        },
      ]}
      onClear={() => {
        setHost(undefined);
        setBlinds(undefined);
      }}
    />
  );
}

const button = () => screen.getByRole("button", { name: /^筛选/ });

afterEach(cleanup);

describe("FilterBar", () => {
  it("opens its panel from the button, and Escape closes it with focus on the button", () => {
    render(<Page />);
    expect(button().getAttribute("aria-expanded")).toBe("false");
    const panel = document.getElementById(button().getAttribute("aria-controls") ?? "");
    expect(panel?.hasAttribute("inert")).toBe(true);

    fireEvent.click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(panel?.hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("radiogroup", { name: "Host" })).toBeTruthy();

    const option = screen.getByRole("radio", { name: "老王" });
    option.focus();
    fireEvent.keyDown(option, { key: "Escape" });
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("counts what is chosen on the button, and 清除 puts it all back", () => {
    render(<Page />);
    fireEvent.click(button());
    expect(button().textContent).toBe(t.ui.filterBar.button(0));
    expect(screen.queryByRole("button", { name: t.ui.filterBar.clearFilters })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "老王" }));
    fireEvent.click(screen.getByRole("radio", { name: "5 / 10" }));
    expect(button().textContent).toBe(t.ui.filterBar.button(2));
    // Stays open while choices are made
    expect(button().getAttribute("aria-expanded")).toBe("true");

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.ui.filterBar.clearFilters }));
    });
    expect(button().textContent).toBe(t.ui.filterBar.button(0));
    expect((screen.getByRole("radio", { name: "全部" }) as HTMLInputElement).checked).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });

  it("offers an option with nothing behind it struck out, and it cannot be chosen", () => {
    render(<Page />);
    fireEvent.click(button());
    const me = screen.getByRole("radio", { name: "我" }) as HTMLInputElement;
    expect(me.disabled).toBe(true);
    expect(me.closest("label")?.className).toContain("line-through");
    fireEvent.click(me);
    expect(me.checked).toBe(false);
    expect(button().textContent).toBe(t.ui.filterBar.button(0));
  });
});
