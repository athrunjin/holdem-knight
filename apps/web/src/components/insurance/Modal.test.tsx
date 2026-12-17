/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormDialog } from "@/components/game/FormDialog";
import { InfoButton } from "@/components/InfoButton";
import { t } from "@/i18n";
import { Modal } from "./Modal";

// jsdom has not the dialog's own way of opening and closing
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(cleanup);

const form = {
  submitLabel: "ok",
  saving: false,
  saveFailed: false,
  onSubmit: () => {},
};

/** Two dialogs, the second in place of the first */
function Steps() {
  const [step, setStep] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setStep(1)}>
        open
      </button>
      {step > 0 && (
        <Modal key={step} title={`step ${step}`} onClose={() => setStep(0)}>
          <button type="button" onClick={() => setStep(step === 1 ? 2 : 0)}>
            next
          </button>
        </Modal>
      )}
    </>
  );
}

/** A page that puts focus in its field once the dialog is gone */
function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {!open && <input aria-label="field" ref={(field) => field?.focus()} />}
      {open && (
        <Modal title="m" onClose={() => setOpen(false)}>
          <button type="button" onClick={() => setOpen(false)}>
            done
          </button>
        </Modal>
      )}
    </>
  );
}

describe("a dialog's name", () => {
  it("is its title", () => {
    render(
      <Modal title="Odds table" onClose={() => {}}>
        text
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Odds table" })).toBeTruthy();
  });

  it("is its title in a form too, made of several pieces", () => {
    render(
      <FormDialog
        {...form}
        title={
          <>
            Ann <span>more</span> 2
          </>
        }
        onClose={() => {}}
      >
        text
      </FormDialog>,
    );
    expect(screen.getByRole("dialog", { name: "Ann more 2" })).toBeTruthy();
  });

  it("is the one given where the title line holds buttons", () => {
    render(
      <Modal title={<button type="button">clear</button>} name="Ann's cards" onClose={() => {}}>
        text
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Ann's cards" })).toBeTruthy();
  });
});

describe("focus after a dialog", () => {
  it.each([false, true])("goes back to the info mark after 知道了 (strict: %s)", (strict) => {
    const page = <InfoButton title="Fee" text="About it" />;
    render(strict ? <StrictMode>{page}</StrictMode> : page);
    const mark = screen.getByRole("button", { name: t.ui.infoButton.about("Fee") });
    mark.focus();
    fireEvent.click(mark);
    const gotIt = screen.getByRole("button", { name: t.ui.infoButton.gotIt });
    gotIt.focus();
    fireEvent.click(gotIt);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it("goes back to what was tapped where a tap gives no focus, as in Safari", () => {
    render(<InfoButton title="Fee" text="About it" />);
    const mark = screen.getByRole("button", { name: t.ui.infoButton.about("Fee") });
    fireEvent.click(mark);
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("button", { name: t.ui.infoButton.gotIt }));
    expect(document.activeElement).toBe(mark);
  });

  it("goes back to the opener from the second of two dialogs, one after the other", () => {
    render(<Steps />);
    const open = screen.getByRole("button", { name: "open" });
    open.focus();
    fireEvent.click(open);
    for (const title of ["step 1", "step 2"]) {
      expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
      const next = screen.getByRole("button", { name: "next" });
      next.focus();
      fireEvent.click(next);
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it("stays where the page has put it meanwhile", () => {
    render(<Page />);
    const open = screen.getByRole("button", { name: "open" });
    open.focus();
    fireEvent.click(open);
    fireEvent.click(screen.getByRole("button", { name: "done" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "field" }));
  });
});

describe("a dialog opened from a form's dialog", () => {
  it("closes alone", () => {
    const onClose = vi.fn();
    render(
      <FormDialog {...form} title="outer" onClose={onClose}>
        <InfoButton title="Fee" text="About it" />
      </FormDialog>,
    );
    fireEvent.click(screen.getByRole("button", { name: t.ui.infoButton.about("Fee") }));
    const inner = screen.getByRole<HTMLDialogElement>("dialog", { name: "Fee" });
    // As Escape does
    fireEvent(inner, new Event("close"));
    expect(screen.queryByRole("dialog", { name: "Fee" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
