/** @vitest-environment jsdom */
import { type InsuranceRule, RULE_30 } from "@holdem-knight/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { Decisions } from "./LeaderQuote";
import { PotCover } from "./PotInsurance";
import type { QuoteDecision } from "./QuoteDecision";

afterEach(cleanup);

const text = t.insurance.potInsurance;

/** A river with 8 outs on a pot of 1,000: 285 is the most on sale, at 3.5. */
const potCover = (decisions: Decisions, rounding?: InsuranceRule["rounding"]) => (
  <PotCover
    label="Main"
    parts={[]}
    potChips={1000}
    saving={false}
    decisions={decisions}
    offers={[
      {
        kind: "overtake",
        input: {
          rule: { ...RULE_30, ...(rounding && { rounding }) },
          street: "river",
          potChips: 1000,
          shareChips: 1000,
          stakeChips: 500,
          outs: 8,
        },
        playerId: "a",
        decisionKey: "offer",
        name: "Outs",
        count: 8,
      },
    ]}
  />
);

function open(rounding?: InsuranceRule["rounding"]) {
  const buy = vi.fn();
  const decisions: Decisions = {
    get: () => undefined,
    buy,
    decline: () => {},
    revise: () => {},
  };
  render(potCover(decisions, rounding));
  return buy;
}

const cell = () => screen.getByRole<HTMLInputElement>("textbox");
function type(value: string) {
  fireEvent.focus(cell());
  fireEvent.change(cell(), { target: { value } });
}
const insure = (chips: string) => screen.getByRole("button", { name: text.insurePremium(chips) });

describe("a custom premium", () => {
  const fives = { mode: "nearest", smallBlinds: 1, chips: 5 } as const;

  it("is sold at the smallest chip, and shown so once the cell is left", () => {
    const buy = open(fives);
    type("28");
    // What is typed stays as typed, and the price is already that of the premium sold
    expect(cell().value).toBe("28");
    insure("30");
    fireEvent.blur(cell());
    expect(cell().value).toBe("30");
    fireEvent.click(insure("30"));
    expect(buy).toHaveBeenCalledWith(
      "offer",
      expect.objectContaining({
        option: expect.objectContaining({ premiumChips: 30, payoutChips: 105 }),
      }),
    );
  });

  it("opens again on the premium shown", () => {
    open(fives);
    type("28");
    fireEvent.blur(cell());
    fireEvent.focus(cell());
    expect(cell().value).toBe("30");
  });

  it("is at least one smallest chip, and goes back to its dash with none", () => {
    open(fives);
    type("1");
    fireEvent.blur(cell());
    expect(cell().value).toBe("5");
    type("");
    fireEvent.blur(cell());
    expect(cell().value).toBe("");
  });

  it("stays in whole chips under a rule with no smallest chip", () => {
    open();
    type("28");
    fireEvent.blur(cell());
    expect(cell().value).toBe("28");
    insure("28");
  });
});

/** The page opened again on an offer decided before, with nothing picked since. */
function Reopened({ decided }: { decided: QuoteDecision }) {
  const [decision, setDecision] = useState<QuoteDecision | undefined>(decided);
  return potCover({
    get: () => decision,
    buy: () => {},
    decline: () => {},
    revise: () => setDecision(undefined),
  });
}

describe("changing a decision made before the page was opened", () => {
  const change = (decided: QuoteDecision) => {
    render(<Reopened decided={decided} />);
    fireEvent.click(screen.getByRole("button", { name: t.insurance.quoteDecision.edit }));
  };
  const bought = (premiumChips: number, payoutChips: number): QuoteDecision => ({
    kind: "bought",
    purchaseId: "p",
    premiumChips,
    payoutChips,
  });

  it("opens on the custom premium that was bought", () => {
    change(bought(100, 350));
    expect(cell().value).toBe("100");
    insure("100");
  });

  it("opens on the cover that was bought", () => {
    change(bought(285, 997));
    expect(cell().value).toBe("");
    insure("285");
  });

  it("opens on the stake after insurance was turned down", () => {
    change({ kind: "declined" });
    insure("143");
  });
});
