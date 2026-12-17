/** @vitest-environment jsdom */
import { DEFAULT_RAKE_RULE } from "@holdem-knight/core";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RakeDialog } from "./RakeDialog";

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
afterEach(cleanup);

describe("the rake records", () => {
  it("leave the pot of a total typed over as a dash", () => {
    render(
      <RakeDialog
        currentChips={300}
        rule={DEFAULT_RAKE_RULE}
        settings={null}
        entries={[
          { id: "a", occurredAt: 1, chips: 100, potChips: 2000 },
          { id: "b", occurredAt: 2, chips: 200, typedOver: true },
        ]}
        undoTo={undefined}
        saving={false}
        saveFailed={false}
        onSave={async () => {}}
        onUndo={async () => {}}
        onClose={() => {}}
      />,
    );
    const [, latest, first] = screen.getAllByRole("row");
    const pot = (row: HTMLElement | undefined) =>
      within(row as HTMLElement).getAllByRole("cell")[2]?.textContent;
    expect(pot(latest)).toBe("—");
    expect(pot(first)).toBe("2,000");
  });
});
