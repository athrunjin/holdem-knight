/** @vitest-environment jsdom */
import {
  cents,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_RAKE_RULE,
  type GameSettings,
  RULE_30,
  type SavedChargeRule,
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

/** A table fee saved under a name, to switch to from its row. */
const WEEKEND: SavedChargeRule = {
  id: "weekend",
  organizerId: "me",
  name: "周末局",
  createdAt: 1,
  kind: "table_fee",
  rule: { amount: cents(8000), minMinutes: 5 },
  currency: "CNY",
};

vi.mock("@/data", () => {
  const none = { list: async () => [] };
  return {
    currentOrganizerId: () => "me",
    repository: {
      insuranceRules: none,
      gameConfigs: none,
      oddsTables: none,
      chargeRules: { list: async () => [WEEKEND] },
    },
  };
});

const { GameSettingsForm } = await import("./GameSettingsForm");

afterEach(cleanup);

const NEXT = "下一步";
const { optionRow } = t.ui;

/** The form with all four options on, as a new game's setup or not, and what it submitted. */
function setUp(optionRows: boolean) {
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
        optionRows={optionRows}
      />
    </QueryClientProvider>,
  );
  return onSubmit;
}

const next = () => fireEvent.click(screen.getByRole("button", { name: NEXT }));
const chevron = (option: string) =>
  screen.getByRole("button", {
    name: new RegExp(`^(${optionRow.showDetails(option)}|${optionRow.hideDetails(option)})$`),
  });

describe("the setup's options as one row each", () => {
  it("start a game with the same settings as the blocks did", () => {
    const blocks = setUp(false);
    next();
    cleanup();
    const rows = setUp(true);
    next();
    expect(rows).toHaveBeenCalledOnce();
    expect(rows.mock.calls[0]).toEqual(blocks.mock.calls[0]);
  });

  it("are closed at first, and the chevron opens and closes the details", () => {
    setUp(true);
    const wage = chevron(t.common.dealerWage);
    expect(wage.getAttribute("aria-expanded")).toBe("false");
    const details = document.getElementById(wage.getAttribute("aria-controls") ?? "");
    expect(details?.hasAttribute("inert")).toBe(true);
    fireEvent.click(wage);
    expect(wage.getAttribute("aria-expanded")).toBe("true");
    expect(details?.hasAttribute("inert")).toBe(false);
    fireEvent.click(wage);
    expect(wage.getAttribute("aria-expanded")).toBe("false");
  });

  it("show only the switch and the name while an option is off, and open nothing when on", () => {
    setUp(true);
    const fee = screen.getByRole("switch", { name: t.common.timeCharge });
    fireEvent.click(fee);
    expect(screen.queryByRole("button", { name: optionRow.showDetails(t.common.timeCharge) })).toBe(
      null,
    );
    fireEvent.click(fee);
    expect(chevron(t.common.timeCharge).getAttribute("aria-expanded")).toBe("false");
  });

  it("switch to a saved setting from the row, without opening its details", async () => {
    const onSubmit = setUp(true);
    fireEvent.click(await screen.findByRole("button", { name: /^台费设置：/, expanded: false }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: WEEKEND.name }));
    expect(chevron(t.common.timeCharge).getAttribute("aria-expanded")).toBe("false");
    next();
    expect(onSubmit.mock.calls[0]?.[0].tableFee).toEqual(WEEKEND.rule);
  });

  it("open an option whose values are invalid when 下一步 is refused", () => {
    const onSubmit = setUp(true);
    const wage = chevron(t.common.dealerWage);
    fireEvent.click(wage);
    fireEvent.change(screen.getByRole("textbox", { name: t.game.chargeSettings.baseRate }), {
      target: { value: "" },
    });
    fireEvent.click(wage);
    expect(wage.getAttribute("aria-expanded")).toBe("false");
    next();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(wage.getAttribute("aria-expanded")).toBe("true");
    expect(chevron(t.common.timeCharge).getAttribute("aria-expanded")).toBe("false");
  });

  it("close an option's details when it is turned off", () => {
    setUp(true);
    fireEvent.click(chevron(t.common.rake));
    const rake = screen.getByRole("switch", { name: t.common.rake });
    fireEvent.click(rake);
    fireEvent.click(rake);
    expect(chevron(t.common.rake).getAttribute("aria-expanded")).toBe("false");
  });
});
