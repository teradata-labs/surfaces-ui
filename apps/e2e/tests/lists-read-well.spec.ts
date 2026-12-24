import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// A long list with a detail panel: the table has the room until a line is chosen, says what it holds, and keeps its
// status and its sorted column where they are read.

async function openList(page: import("@playwright/test").Page) {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: "render_surface (list and detail)" }).click();
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 8000 });
    await expect(app.getByRole("columnheader").first()).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 60_000 });
  return app;
}

test("a detail panel with nothing to show gives its room to the table, and takes it when a line is chosen", async ({ page }) => {
  const app = await openList(page);
  const grid = app.locator(".sf-grid").first();
  // The cell the panel sits in (its box inside is clipped by the cell, which is what has the width).
  const card = app.locator(".sf-a2-card").first().locator("xpath=..");
  await expect(app.locator(".sf-grid-summary")).toContainText(/^60 rows · /);
  // The panel's own column is gone: no width, nothing to tab to, and the table spans the row.
  await expect.poll(async () => (await card.boundingBox())?.width ?? 0).toBeLessThan(2);
  const wide = (await grid.boundingBox())!.width;
  const row = (await app.locator(".sf-a2-row").first().boundingBox())!.width;
  expect(wide).toBeGreaterThan(row - 4);
  await app.getByRole("gridcell").filter({ hasText: /^PN-/ }).first().click();
  await expect.poll(async () => (await card.boundingBox())?.width ?? 0).toBeGreaterThan(300);
  expect((await grid.boundingBox())!.width).toBeLessThan(row - 300);
});

test("the line above a long list says how many rows, what is added up and how it is sorted, once", async ({ page }) => {
  const app = await openList(page);
  const summary = app.locator(".sf-grid-summary");
  await expect(summary).toHaveText(/^60 rows · \$[\d.]+[KM] value at stake · sorted by Value at stake, highest first$/);
  // The footer only announces the count.
  await expect(app.locator(".sf-grid-footer [aria-live=polite]")).toHaveClass(/sf-visually-hidden/);
  // Large money is written in whole dollars, and a time of day as a time.
  const body = await app.locator(".sf-grid").first().innerText();
  expect(body).not.toMatch(/\$[\d,]{5,}\.\d\d/);
  expect(body).not.toMatch(/\b\d{10,}\b/);
});

test("a status column is in view at a narrow width, and no heading is cut", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  const app = await openList(page);
  const heads = await app.getByRole("columnheader").allInnerTexts();
  expect(heads.map((h) => h.trim())).toContain("Status");
  expect(await app.locator(".sf-grid-name").evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth + 1).length)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
});
