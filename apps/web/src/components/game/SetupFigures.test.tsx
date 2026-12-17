/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { FigureInput } from "./SetupFigures";

afterEach(cleanup);

let reported = "";
function Field({ wholeNumber = false }: { wholeNumber?: boolean }) {
  const [value, setValue] = useState("5");
  reported = value;
  return <FigureInput label="n" value={value} onChange={setValue} wholeNumber={wholeNumber} />;
}
const field = () => screen.getByRole<HTMLInputElement>("textbox");
const type = (value: string) => fireEvent.change(field(), { target: { value } });

describe("a number typed with a comma", () => {
  it("keeps its comma while it is typed, and is read right at every key", () => {
    render(<Field />);
    fireEvent.focus(field());
    for (const [typed, read] of [
      ["1,2", "1.2"],
      ["1,20", "1.20"],
      ["1,200", "1200"],
    ] as const) {
      type(typed);
      expect(field().value).toBe(typed);
      expect(reported).toBe(read);
    }
    fireEvent.blur(field());
    expect(field().value).toBe("1200");
  });

  it("shows a decimal comma as a point once the field is left", () => {
    render(<Field />);
    fireEvent.focus(field());
    type("25,50");
    fireEvent.blur(field());
    expect(field().value).toBe("25.50");
  });

  it("drops the comma at once from a whole number", () => {
    render(<Field wholeNumber />);
    fireEvent.focus(field());
    type("1,200");
    expect(field().value).toBe("1200");
  });
});

describe("the room around a short number", () => {
  it("belongs to the number, so a tap beside its digits lands in it", () => {
    render(<Field />);
    expect(field().closest("label")?.control).toBe(field());
    expect(screen.getByLabelText("n")).toBe(field());
  });
});
