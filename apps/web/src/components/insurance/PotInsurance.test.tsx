/** @vitest-environment jsdom */
import { type InsuranceRule, RULE_30 } from "@holdem-knight/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { Decisions } from "./LeaderQuote";
import { PotCover } from "./PotInsurance";

afterEach(cleanup);

const text = t.insurance.potInsurance;

/** A river with 8 outs on a pot of 1,000: 285 is the most on sale, at 3.5. */
function open(rounding?: InsuranceRule["rounding"]) {
  const buy = vi.fn();
  const decisions: Decisions = {
    get: () => undefined,
    buy,
    decline: () => {},
    revise: () => {},
  };
  render(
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
    />,
  );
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
