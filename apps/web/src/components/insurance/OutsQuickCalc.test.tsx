/** @vitest-environment jsdom */
import {
  type InsuranceHand,
  type InsuranceRule,
  playerHandResults,
  RULE_30,
} from "@holdem-knight/core";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { OutsQuickCalc } from "./OutsQuickCalc";

// jsdom has no modal dialogs: one is open while it is on the page
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
});
afterEach(cleanup);

const { outsQuickCalc: text, potInsurance, handSummary } = t.insurance;
const SEATS = [
  { id: "a", name: "Ada", chips: 1000 },
  { id: "b", name: "Bea", chips: 1000 },
];
const BLANK: InsuranceHand = {
  id: "hand",
  organizerId: "organizer",
  gameId: "game",
  status: "open",
  step: "players",
  players: [],
  pools: [],
  board: [],
  purchases: [],
  declined: [],
  createdAt: 0,
};

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Ada ahead of Bea, both all in for 1,000, and the hands it finished. */
function open(tieOuts: InsuranceRule["tieOuts"]) {
  const finished: InsuranceHand[] = [];
  render(
    <OutsQuickCalc
      rule={{ ...RULE_30, tieOuts }}
      seats={SEATS}
      store={{
        save: () => {},
        discard: () => {},
        finish: async (hand) => {
          finished.push(hand);
        },
      }}
      seat={undefined}
      createHand={() => BLANK}
    />,
  );
  return finished;
}

/** Bea's outs, 4 as the dialog opens, with the tie cards typed. */
function enterOuts(ties: number) {
  tap(text.enterSOuts("Bea"));
  fireEvent.change(document.querySelector("#quick-ties") as HTMLInputElement, {
    target: { value: String(ties) },
  });
  tap(t.common.confirm);
}

/** The buttons that say what the card did. */
function askWhatCame(street: string) {
  tap(text.record(street));
  const dialog = screen.getByRole("dialog");
  return within(dialog)
    .getAllByRole("button")
    .map((button) => button.textContent);
}

describe("recording the river from a count of outs", () => {
  it("splits the pot on a tie no cover was sold on, and the cover bought has missed", async () => {
    const finished = open("exclude");
    tap(t.common.river);
    enterOuts(0);
    tap(new RegExp(`^${potInsurance.insure}`));
    expect(askWhatCame(t.common.river)).toEqual([text.hit2, t.common.tie, text.missed]);
    tap(t.common.tie);
    tap(handSummary.confirmAndReturnToTheGame);
    await waitFor(() => expect(finished).toHaveLength(1));
    const [hand] = finished as [InsuranceHand];
    expect(hand.purchases.map((p) => p.hit)).toEqual([false]);
    const [a, b] = playerHandResults(hand);
    expect(b?.potChips).toBeGreaterThanOrEqual(1000);
    expect(a?.potChips).toBe(b?.potChips);
  });

  it("has no tie to record on the turn, as the river is still to come", () => {
    open("exclude");
    enterOuts(0);
    tap(potInsurance.dontBuy);
    expect(askWhatCame(t.common.turn)).toEqual([text.hit2, text.missed]);
  });

  it("records a tie through its own cover where one is sold, and once only", () => {
    open("include");
    tap(t.common.river);
    enterOuts(2);
    for (const button of screen.getAllByRole("button", { name: potInsurance.dontBuy })) {
      fireEvent.click(button);
    }
    expect(askWhatCame(t.common.river)).toEqual([
      text.hit(t.common.outdraw),
      text.hit(t.common.tie),
      text.missed,
    ]);
  });

  it("still records a tie where tie cards are sold and none were counted", () => {
    open("include");
    tap(t.common.river);
    enterOuts(0);
    tap(potInsurance.dontBuy);
    expect(askWhatCame(t.common.river)).toEqual([text.hit2, t.common.tie, text.missed]);
  });

  it("goes back from the summary of a tie to the river as it was", () => {
    open("exclude");
    tap(t.common.river);
    enterOuts(0);
    tap(potInsurance.dontBuy);
    askWhatCame(t.common.river);
    tap(t.common.tie);
    expect(screen.getAllByText(handSummary.won)).toHaveLength(2);
    tap(handSummary.previousStep);
    askWhatCame(t.common.river);
    tap(text.missed);
    expect(screen.getAllByText(handSummary.won)).toHaveLength(1);
  });
});
