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
    // The frame can load again while the host settles, which takes a surface sent before away: it must still be there a moment later.
    await page.waitForTimeout(1500);
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 1000 });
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

async function openFilters(page: import("@playwright/test").Page) {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: "render_surface (filter bar and a waiting table)" }).click();
    await expect(app.getByRole("button", { name: "Filter", exact: true })).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await expect(app.getByRole("button", { name: "Filter", exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  return app;
}

test("with no filter set a filter bar is one quiet button, and the builder opens in the top layer", async ({ page }) => {
  const app = await openFilters(page);
  const button = app.getByRole("button", { name: "Filter", exact: true });
  // No builder on the page, no chips, no Clear all.
  await expect(app.getByRole("form", { name: "Add a filter" })).toBeHidden();
  await expect(app.getByRole("button", { name: "Clear all" })).toHaveCount(0);
  await button.click();
  const panel = app.getByRole("dialog", { name: "Filter" });
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => el.matches(":popover-open"))).toBe(true);
  // The panel is placed under the button, wherever the frame sits.
  const at = (await button.boundingBox())!;
  const box = (await panel.boundingBox())!;
  expect(Math.abs(box.x - at.x)).toBeLessThan(40);
  expect(box.y).toBeGreaterThan(at.y);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  // A filter becomes a chip in words, with Clear all; taking it off leaves the quiet button again.
  await button.click();
  await app.getByLabel("Column").selectOption({ label: "Country" });
  await app.getByLabel("Value").fill("USA");
  await app.getByRole("button", { name: "Add filter" }).click();
  await expect(app.getByRole("list", { name: "Active filters" })).toContainText(/contains USA/);
  await expect(button).toBeFocused();
  await app.getByRole("button", { name: "Clear all" }).click();
  await expect(app.getByRole("list", { name: "Active filters" })).toHaveCount(0);
});

test("a table that waits for a choice says which, in plain words", async ({ page }) => {
  const app = await openFilters(page);
  await expect(app.getByText("Choose supplier first")).toBeVisible();
  const text = await app.locator("body").innerText();
  expect(text).not.toMatch(/\/chosen|has no value/);
});
