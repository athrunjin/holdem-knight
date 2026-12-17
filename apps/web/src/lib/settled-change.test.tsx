/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettledChange } from "./settled-change";

const asked = vi.fn<(next: string) => boolean>();
beforeEach(() => void asked.mockReset().mockReturnValue(true));
afterEach(cleanup);

/** Settings asked about before they apply, with a field that tidies 7.50 to 7.5 as it is left. */
function Settings() {
  const [saved, setSaved] = useState("5");
  const settled = useSettledChange(saved, (next) => {
    if (!asked(next)) return false;
    setSaved(next);
    return true;
  });
  return (
    <div {...settled.containerProps}>
      <input
        aria-label="rate"
        type="text"
        value={settled.value}
        onChange={(event) => settled.change(event.target.value)}
        onBlur={() => {
          const tidy = String(Number(settled.value));
          if (tidy !== settled.value) settled.change(tidy);
        }}
      />
      <input aria-label="other" type="text" />
      <button type="button" onClick={() => settled.change("10")}>
        ten
      </button>
    </div>
  );
}

const rate = () => screen.getByLabelText<HTMLInputElement>("rate");
const type = (value: string) => fireEvent.input(rate(), { target: { value } });

describe("useSettledChange", () => {
  it("asks once about a number tidied as its field is left", () => {
    render(<Settings />);
    type("7.50");
    expect(asked).not.toHaveBeenCalled();
    fireEvent.blur(rate());
    expect(asked.mock.calls).toEqual([["7.5"]]);
    expect(rate().value).toBe("7.5");
  });

  it("waits while another field among the settings is typed in, tidied or not", () => {
    render(<Settings />);
    type("7.50");
    fireEvent.blur(rate(), { relatedTarget: screen.getByLabelText("other") });
    expect(asked).not.toHaveBeenCalled();
    expect(rate().value).toBe("7.5");
    fireEvent.blur(screen.getByLabelText("other"));
    expect(asked.mock.calls).toEqual([["7.5"]]);
  });

  it("shows the settings as they were once a change is turned down", () => {
    asked.mockReturnValue(false);
    render(<Settings />);
    type("7.50");
    fireEvent.blur(rate());
    expect(asked).toHaveBeenCalledTimes(1);
    expect(rate().value).toBe("5");
  });

  it("puts a tap through at once", () => {
    render(<Settings />);
    fireEvent.click(screen.getByRole("button"));
    expect(asked.mock.calls).toEqual([["10"]]);
  });
});
