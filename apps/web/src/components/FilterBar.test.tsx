/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { FilterBar, type FilterChip, foldedOf, shortName } from "./FilterBar";

const OPTIONS = ["insurance", "wage"];

/**
 * A page with a Host row (no 我: the account has no game of its own), the blinds with one value
 * only, 未结清 and 设置, as the pages build them.
 */
function Page({ blinds = ["5/10"] }: { blinds?: readonly string[] }) {
  const [host, setHost] = useState<readonly string[]>([]);
  const [unsettled, setUnsettled] = useState(false);
  const [options, setOptions] = useState<readonly string[]>(OPTIONS);
  const filters: FilterChip[] = [
    {
      kind: "choice",
      label: "Host",
      on: host,
      values: [
        { value: "space-a", label: "老王", face: "老王" },
        { value: "space-b", label: shortName("Michael Thompson"), face: "Michael Thompson" },
      ],
      onChange: setHost,
    },
    {
      kind: "toggle",
      label: "未结清",
      option: "未结清",
      on: unsettled,
      onChange: setUnsettled,
    },
    {
      kind: "choice",
      label: "盲注",
      on: [],
      values: blinds.map((value) => ({ value, label: value, face: value })),
      onChange: () => {},
    },
    {
      kind: "multi",
      label: "设置",
      values: OPTIONS.map((value) => ({ value, label: value, className: "text-win" })),
      on: options,
      onChange: setOptions,
    },
  ];
  return (
    <>
      <FilterBar
        filters={filters}
        onClear={() => {
          setHost([]);
          setUnsettled(false);
          setOptions(OPTIONS);
        }}
      />
      <a href="#elsewhere">behind</a>
    </>
  );
}

const button = () => screen.getByRole("button", { name: /^筛选/ });
const panelOf = () => document.getElementById(button().getAttribute("aria-controls") ?? "");

afterEach(cleanup);

describe("FilterBar", () => {
  it("opens its panel from the button; Escape and 收起 close it with focus on the button", () => {
    render(<Page />);
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(panelOf()?.hasAttribute("inert")).toBe(true);

    fireEvent.click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(panelOf()?.hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("group", { name: "Host" })).toBeTruthy();

    const option = screen.getByRole("checkbox", { name: "老王" });
    option.focus();
    fireEvent.keyDown(option, { key: "Escape" });
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());

    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: t.ui.filterBar.collapse }));
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("keeps each row's element from one opening to the next, so the rows fade in from closed", () => {
    render(<Page />);
    const host = screen.getByRole("group", { hidden: true, name: "Host" });
    fireEvent.click(button());
    expect(screen.getByRole("group", { name: "Host" })).toBe(host);
    fireEvent.click(button());
    fireEvent.click(button());
    expect(screen.getByRole("group", { name: "Host" })).toBe(host);
  });

  it("shows a row only with something to choose, with no 不限 or 全部", () => {
    render(<Page />);
    fireEvent.click(button());
    const panel = panelOf();
    // One blinds only: no row
    expect(screen.queryByRole("group", { name: "盲注" })).toBeNull();
    expect(screen.getByRole("group", { name: "未结清" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "设置" })).toBeTruthy();
    expect(panel?.textContent).not.toContain("不限");
    expect(panel?.textContent).not.toContain("全部");
    expect(screen.queryByRole("checkbox", { name: "我" })).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("shows the blinds row with two values", () => {
    render(<Page blinds={["5/10", "10/20"]} />);
    fireEvent.click(button());
    expect(screen.getByRole("group", { name: "盲注" })).toBeTruthy();
  });

  it("lights several options of a row, puts a lit one out, and counts each row once", () => {
    render(<Page />);
    fireEvent.click(button());
    expect(button().textContent).toBe(t.ui.filterBar.button(0));
    expect(screen.queryByRole("button", { name: t.ui.filterBar.clearFilters })).toBeNull();

    const wang = screen.getByRole("checkbox", { name: "老王" }) as HTMLInputElement;
    const michael = screen.getByRole("checkbox", { name: "Michael Thompson" }) as HTMLInputElement;
    fireEvent.click(wang);
    fireEvent.click(michael);
    expect(wang.checked).toBe(true);
    expect(michael.checked).toBe(true);
    expect(button().textContent).toBe(t.ui.filterBar.button(1));
    fireEvent.click(wang);
    expect(wang.checked).toBe(false);
    expect(michael.checked).toBe(true);

    // 设置: all on at first, one off counts as one, struck through
    const insurance = screen.getByRole("checkbox", { name: "insurance" }) as HTMLInputElement;
    expect(insurance.checked).toBe(true);
    fireEvent.click(insurance);
    expect(insurance.checked).toBe(false);
    expect(insurance.closest("label")?.innerHTML).toContain("line-through");
    expect(button().textContent).toBe(t.ui.filterBar.button(2));
    // Stays open while choices are made
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });

  it("puts every row back on 清除, leaves the panel open and focus on the button", () => {
    render(<Page />);
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("checkbox", { name: "老王" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "未结清" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "wage" }));
    expect(button().textContent).toBe(t.ui.filterBar.button(3));

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: t.ui.filterBar.clearFilters }));
    });
    expect(button().textContent).toBe(t.ui.filterBar.button(0));
    expect((screen.getByRole("checkbox", { name: "老王" }) as HTMLInputElement).checked).toBe(
      false,
    );
    expect((screen.getByRole("checkbox", { name: "wage" }) as HTMLInputElement).checked).toBe(true);
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(button());
    expect(screen.queryByRole("button", { name: t.ui.filterBar.clearFilters })).toBeNull();
  });

  it("shows a long name cut short, whole as its reader's name and its title", () => {
    render(<Page />);
    fireEvent.click(button());
    const label = screen.getByRole("checkbox", { name: "Michael Thompson" }).closest("label");
    expect(label?.textContent).toBe("Mic…son");
    expect(label?.getAttribute("title")).toBe("Michael Thompson");
    expect(screen.getByRole("checkbox", { name: "老王" }).closest("label")?.title).toBe("");
  });

  it("closes on a tap behind the dim, which does nothing else", () => {
    render(<Page />);
    fireEvent.click(button());
    const behind = screen.getByText("behind");
    let reached = false;
    behind.addEventListener("click", () => {
      reached = true;
    });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      behind.dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);
    expect(reached).toBe(false);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("dims the rest of the page while open", () => {
    render(<Page />);
    const behind = screen.getByText("behind");
    fireEvent.click(button());
    expect(behind.getAttribute("data-filter-dim")).toBe("on");
    fireEvent.click(button());
    expect(behind.getAttribute("data-filter-dim")).toBe("off");
  });

  it("leaves nothing behind when it goes while open: the page hears taps, and the dim goes", () => {
    vi.useFakeTimers();
    try {
      const behind = document.createElement("button");
      behind.textContent = "elsewhere";
      document.body.append(behind);
      const { unmount } = render(<Page />);
      fireEvent.click(button());
      expect(behind.getAttribute("data-filter-dim")).toBe("on");
      unmount();

      let reached = false;
      behind.addEventListener("click", () => {
        reached = true;
      });
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      behind.dispatchEvent(click);
      expect(reached).toBe(true);
      expect(click.defaultPrevented).toBe(false);

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(document.querySelector("[data-filter-dim]")).toBeNull();
      behind.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives focus to the button when a tap on the dim closes it with focus in the panel", () => {
    render(<Page />);
    fireEvent.click(button());
    const option = screen.getByRole("checkbox", { name: "老王" });
    option.focus();
    const behind = screen.getByText("behind");
    act(() => {
      fireEvent.pointerDown(behind);
      fireEvent.mouseDown(behind);
      fireEvent.click(behind);
    });
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("closes when no row is left, and does not open again by itself when rows come back", () => {
    const bar = (values: readonly string[]) => (
      <FilterBar
        filters={[
          {
            kind: "choice",
            label: "盲注",
            on: [],
            values: values.map((value) => ({ value, label: value, face: value })),
            onChange: () => {},
          },
        ]}
      />
    );
    const { rerender } = render(bar(["5/10", "10/20"]));
    fireEvent.click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");

    rerender(bar(["5/10"]));
    expect(screen.queryByRole("button", { name: /^筛选/ })).toBeNull();

    rerender(bar(["5/10", "10/20"]));
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-filter-dim]")).toBeNull();
  });

  it("closes when focus goes by keyboard to something outside it, and leaves focus there", () => {
    const { container } = render(<Page />);
    fireEvent.click(button());
    const collapse = screen.getByRole("button", { name: t.ui.filterBar.collapse });
    const option = screen.getByRole("checkbox", { name: "老王" });
    // Within the panel, to nowhere (another window), or to what holds the bar (a tap on a chip's
    // text gives focus to `main`), it stays open
    fireEvent.focusOut(collapse, { relatedTarget: option });
    fireEvent.focusOut(collapse, { relatedTarget: null });
    fireEvent.focusOut(option, { relatedTarget: document.body });
    fireEvent.focusOut(option, { relatedTarget: container });
    expect(button().getAttribute("aria-expanded")).toBe("true");

    const behind = screen.getByText("behind");
    collapse.focus();
    act(() => {
      behind.focus();
      fireEvent.focusOut(collapse, { relatedTarget: behind });
    });
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(behind);
  });

  it("closes on Escape from the currency chip too", () => {
    render(
      <FilterBar
        currency={{ value: "CNY", options: ["CNY", "AUD"], onChange: () => {} }}
        filters={[
          {
            kind: "choice",
            label: "盲注",
            on: [],
            values: ["5/10", "10/20"].map((value) => ({ value, label: value, face: value })),
            onChange: () => {},
          },
        ]}
      />,
    );
    fireEvent.click(button());
    const chip = screen.getByRole("button", { name: new RegExp(t.me.income.currency) });
    fireEvent.keyDown(chip, { key: "Escape" });
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  it("does not remember the panel: a page opens with it closed", () => {
    const { unmount } = render(<Page />);
    fireEvent.click(button());
    unmount();
    render(<Page />);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("has no 筛选 button and no divider with no row to show", () => {
    render(
      <FilterBar
        currency={{ value: "CNY", options: ["CNY"], onChange: () => {} }}
        filters={[
          {
            kind: "choice",
            label: "盲注",
            on: [],
            values: [{ value: "5/10", label: "5 / 10", face: "5 / 10" }],
            onChange: () => {},
          },
          { kind: "multi", label: "设置", values: [], on: [], onChange: () => {} },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: /^筛选/ })).toBeNull();
    expect(document.querySelector(".bg-line.w-px")).toBeNull();
  });
});

describe("shortName", () => {
  it("keeps a name of seven characters whole and cuts one of eight", () => {
    expect(shortName("一二三四五六七")).toBe("一二三四五六七");
    expect(shortName("一二三四五六七八")).toBe("一二三…六七八");
    expect(shortName("Michael Thompson")).toBe("Mic…son");
  });

  it("counts characters, not code units", () => {
    const seven = "😀😀😀😀😀😀😀";
    expect(shortName(seven)).toBe(seven);
    expect(shortName("𠀀𠀁𠀂ab𠀃𠀄𠀅")).toBe("𠀀𠀁𠀂…𠀃𠀄𠀅");
  });
});

describe("foldedOf", () => {
  it("folds nothing where the row fits two lines", () => {
    expect(foldedOf([100, 100, 100, 100], [false, false, false, false], 210, 6, 60)).toEqual([]);
  });

  it("folds unlit ones from the end until the rest and 更多 fit two lines", () => {
    // Two of 100 to a line: five need three lines, so the last two give way to 更多
    expect(
      foldedOf([100, 100, 100, 100, 100], [false, false, false, false, false], 210, 6, 60),
    ).toEqual([4, 3]);
  });

  it("never folds a lit one", () => {
    expect(
      foldedOf([100, 100, 100, 100, 100], [false, false, false, false, true], 210, 6, 60),
    ).toEqual([3, 2]);
  });
});
