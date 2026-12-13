import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// The quality scorecard on its Components page: the picked model's own checks, fourteen runs each, at both widths.
test("QualityScorecard puts failing checks first, says how long each has stood, and fits a phone @phone", async ({ page: p }) => {
  await p.goto("/?source=retail&component=QualityScorecard#catalog");
  const card = p.getByRole("region", { name: "Preview" }).locator(".sf-quality");
  await expect(card.locator(".sf-quality-summary")).toContainText(/\d+ of \d+ checks passing as of Nov 12/);
  await expect(card.locator('[data-change="began"]')).toContainText("Began failing in the latest run:");
  const table = card.getByRole("region", { name: /^Data quality/ });
  // The first check listed is one that fails now, with one mark for each of the fourteen runs.
  const first = table.locator("tbody tr[data-state]").first();
  await expect(first).toHaveAttribute("data-state", "fail");
  await expect(first.locator(".sf-quality-cell")).toHaveCount(14);
  await expect(first.getByRole("button", { name: /^See what breaks it ?: / })).toBeVisible();
  // A run that found rows is drawn taller than one that passed: the strip does not rest on its colours.
  const tall = await first.locator('.sf-quality-cell[data-state="fail"]').first().evaluate((el) => el.getBoundingClientRect().height);
  const short = await table.locator('.sf-quality-cell[data-state="pass"]').first().evaluate((el) => el.getBoundingClientRect().height);
  expect(tall).toBeGreaterThan(short * 2);
  // A wide table scrolls inside itself, reachable by keyboard, and never moves the page sideways.
  await p.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(p)).toEqual([]);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
