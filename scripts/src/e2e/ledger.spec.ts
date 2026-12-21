import { expect, test } from "playwright/test";

test("a guest records a rebuy, cashes both players out and settles the game", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.clock.install();
  await page.goto("/games/new");
  await button("Next: choose players").tap();
  for (const name of ["Alex", "Sam"]) {
    await page.getByLabel("Search or add a player").fill(name);
    await button(`Create “${name}” and select`).tap();
    await expect(button(`Unselect ${name}`)).toBeVisible();
  }
  await button("Start · 2 players").tap();

  // Each player starts with one 200-chip buy-in at one yuan per chip.
  await button("Enter Alex’s buy-ins. Now 1").tap();
  await button("One buy-in more").tap();
  await button("Confirm +1").tap();
  await expect(button("Enter Alex’s buy-ins. Now 2")).toBeVisible();
  await expect(button("Enter Sam’s buy-ins. Now 1")).toBeVisible();

  // Alex returns 50 fewer chips than bought and Sam returns 50 more.
  for (const [name, chips] of [
    ["Alex", "350"],
    ["Sam", "250"],
  ] as const) {
    const card = page.getByRole("region", { name, exact: true });
    const stack = card.getByLabel(`${name}’s chips`);
    await stack.fill(chips);
    await stack.blur();
    await expect(stack).toHaveValue(chips);
    await card.getByRole("button", { name, exact: true }).tap();
    await card.getByRole("button", { name: /^Cash out/ }).tap();
    // A tap within 350 ms is ignored as a double tap. Confirmation expires after 5 s.
    await page.clock.fastForward(500);
    await card.getByRole("button", { name: "Confirm", exact: true }).tap();
    await expect(card).toBeHidden();
  }

  await button("Settle").tap();
  await button("Confirm settlement").tap();
  await expect(button("Edit result")).toBeVisible();
  await page.reload();
  await expect(button("Edit result")).toBeVisible();
  await button("Transfers").tap();
  const transfer = page.getByRole("listitem").filter({ has: button("Alex pays Sam done") });
  await expect(transfer.getByText("¥50", { exact: true })).toBeVisible();
});
