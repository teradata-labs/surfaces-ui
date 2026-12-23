import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// A grid's refresh button and a page that writes its tiers once: the footer a reader sees, and what the agent is sent.

for (const mode of ["Light", "Dark"]) {
  test(`a kept result's footer is one refresh button, named with its time, that passes axe in ${mode.toLowerCase()} @phone`, async ({ page }) => {
    // `?kept` marks every first answer as a result kept five minutes ago (`keptResults` in the playground's source.ts).
    await page.goto("/?source=retail&component=DataGrid&kept=1#catalog");
    const preview = page.getByRole("region", { name: "Preview" });
    await preview.getByRole("radio", { name: mode }).check();
    const refresh = preview.getByRole("button", { name: /^Refresh\. Rows as of \d/ });
    await expect(refresh).toBeVisible();
    const footer = preview.locator(".sf-grid-footer").first();
    await expect(footer).not.toContainText(/Run again|\bms\b|Page \d+ of/);
    // The count is the query's own, not a placeholder.
    await expect(footer).toContainText(/\b[1-9][\d,]* rows?/);
    // One short line of muted time beside the icon.
    // The time says what it is ("As of 8:24 AM"), not a bare clock.
    expect(await refresh.locator(".sf-grid-refresh-time").innerText()).toMatch(/^As of .*\d/);
    // The tooltip shows on keyboard focus, and pressing the button keeps focus on it.
    await refresh.focus();
    await expect(page.getByRole("tooltip")).toContainText(/^As of .+ · Refresh$/);
    await page.keyboard.press("Enter");
    await expect(refresh).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("a chart and a grid read one map of tiers, and a chart's advice goes to the model and not onto the page", async ({ page }) => {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  const grid = app.getByRole("grid").first();
  // The frame loads again while the host settles; a surface sent before its last load is lost, so ask again until it is drawn.
  await expect(async () => {
    await page.getByRole("button", { name: "render_surface (tiers)" }).click();
    await expect(app.getByText("Gold").first()).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 60_000 });
  await expect(grid).toBeVisible();
  // Words, never the codes: in the badges, and in the chart's own text reading.
  const text = await app.locator("body").innerText();
  expect(text).not.toMatch(/\b(GOLD|SILVER|BRONZE)\b/);
  const stacked = app.locator(".sf-chart").first();
  await expect(stacked.locator("canvas")).toBeVisible();
  expect(await stacked.innerText()).not.toMatch(/\b(GOLD|SILVER|BRONZE)\b/);
  // The 25 bars over time say nothing to a reader...
  await expect(app.locator(".sf-chart-advice")).toHaveCount(0);
  expect(text).not.toMatch(/Better:|hide the trend/);
  // ...and are told to the model, in a note that is not an error.
  await expect(page.locator(".mcp").getByText(/app → model context: .*bars in a row hide the trend they make/)).toBeVisible();
  await expect(page.locator(".mcp").getByText(/app → chat:.*surface error/i)).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
});
