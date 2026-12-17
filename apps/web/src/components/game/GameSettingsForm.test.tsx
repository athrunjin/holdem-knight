/** @vitest-environment jsdom */
import {
  cents,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_RAKE_RULE,
  type GameSettings,
  RULE_30,
  toGameSettingsForm,
} from "@holdem-knight/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";

// jsdom lays nothing out
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("@/data", () => {
  const none = { list: async () => [] };
  return {
    currentOrganizerId: () => "me",
    repository: { insuranceRules: none, gameConfigs: none, oddsTables: none, chargeRules: none },
  };
});

const { GameSettingsForm } = await import("./GameSettingsForm");

afterEach(cleanup);

const NEXT = "下一步";
const { chargeSettings, gameSettingsForm } = t.game;

/** The form with all four options on, and what it was submitted with. */
function setUp() {
  const onSubmit = vi.fn<(settings: GameSettings) => void>();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GameSettingsForm
        initial={toGameSettingsForm(DEFAULT_GAME_SETTINGS)}
        submitLabel={NEXT}
        initialInsurance={{ ...RULE_30, rounding: { mode: "down", smallBlinds: 1 } }}
        initialTableFee={{ amount: cents(5000), minMinutes: 5 }}
        initialWage={{ hourly: cents(3000) }}
        initialRake={DEFAULT_RAKE_RULE}
        saving={false}
        saveFailed={false}
        onSubmit={onSubmit}
      />
    </QueryClientProvider>,
  );
  return onSubmit;
}

/** Types in the first field of that name: insurance and rake both have a smallest chip. */
const type = (label: string, value: string) =>
  fireEvent.change(screen.getAllByRole("textbox", { name: label })[0] as HTMLElement, {
    target: { value },
  });
const next = () => fireEvent.click(screen.getByRole("button", { name: NEXT }));
const marked = () =>
  screen
    .getAllByRole("textbox")
    .filter((input) => input.getAttribute("aria-invalid") === "true")
    .map((input) => input.getAttribute("aria-label"));

describe("a value put right after 下一步 refused it", () => {
  it.each([
    ["the table fee", chargeSettings.baseCharge, "60", chargeSettings.enterAValidNumber],
    ["the wage", chargeSettings.baseRate, "40", chargeSettings.enterAValidNumber],
    ["the rake", chargeSettings.rake, "4", chargeSettings.mustBeMoreThan0And],
    ["the insurance's smallest chip", t.insurance.insuranceRounding.smallestChipSb, "2", null],
  ])("is no longer marked, for %s", (_, label, good, message) => {
    const onSubmit = setUp();
    type(label, "");
    next();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(marked()).toEqual([label]);
    if (message) expect(screen.queryByText(message)).not.toBeNull();
    expect(screen.queryByText(gameSettingsForm.someValuesArentValidCheckThe)).not.toBeNull();

    type(label, good);
    expect(marked()).toEqual([]);
    if (message) expect(screen.queryByText(message)).toBeNull();
    expect(screen.queryByText(gameSettingsForm.someValuesArentValidCheckThe)).toBeNull();
    next();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("leaves another that is still wrong marked", () => {
    setUp();
    type(chargeSettings.baseCharge, "");
    type(chargeSettings.baseRate, "");
    next();
    type(chargeSettings.baseRate, "40");
    expect(marked()).toEqual([chargeSettings.baseCharge]);
    expect(screen.queryByText(gameSettingsForm.someValuesArentValidCheckThe)).not.toBeNull();
  });
});
