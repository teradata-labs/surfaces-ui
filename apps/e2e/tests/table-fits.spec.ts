import { expect, test } from "@playwright/test";

// A table in a card: it takes the whole width of its container, shows whole rows (at least six) however small the height it was
// given, writes every heading whole and has no column behind a scroll when the room is there.

async function openCard(page: import("@playwright/test").Page) {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: "render_surface (a table in a card)" }).click();
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 8000 });
    await expect(app.getByRole("columnheader").first()).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  return app;
}

test("a table in a card fills the card's width when the side beside it has nothing yet", async ({ page }) => {
  const app = await openCard(page);
  const card = app.locator(".sf-a2-card").first();
  const grid = app.locator(".sf-grid").first();
  const root = app.locator(".sf-a2-grid").first();
  const room = (await root.boundingBox())!.width;
  const cardWidth = (await card.boundingBox())!.width;
  const gridWidth = (await grid.boundingBox())!.width;
  // The side column holds a caption and a hidden card: its track is given to the table.
  expect(cardWidth).toBeGreaterThan(room - 4);
  // The grid fills the card but for the card's own padding.
  expect(gridWidth).toBeGreaterThan(cardWidth - 64);
  expect(gridWidth).toBeLessThanOrEqual(cardWidth);
});

test("a table in a card shows at least six whole rows, and no row is cut through", async ({ page }) => {
  const app = await openCard(page);
  const scroller = app.locator(".sf-grid-scroll").first();
  // Both read inside the frame, so they share one origin.
  const view = (await scroller.evaluate((el) => el.getBoundingClientRect().toJSON())) as { y: number; height: number };
  const rows = app.locator(".sf-grid-row");
  const boxes = (await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) as { top: number; bottom: number }[];
  const whole = boxes.filter((b) => b.top >= view.y - 1 && b.bottom <= view.y + view.height + 1);
  expect(whole.length).toBeGreaterThanOrEqual(6);
  // No row is part in and part out of the view.
  const cut = boxes.filter((b) => b.bottom > view.y + 1 && b.top < view.y + view.height - 1 && !(b.top >= view.y - 1 && b.bottom <= view.y + view.height + 1));
  expect(cut).toEqual([]);
});

test("no heading is cut, and no column is behind a scroll when the room is there", async ({ page }) => {
  const app = await openCard(page);
  expect(await app.locator(".sf-grid-name").evaluateAll((names) => names.filter((n) => n.scrollWidth > n.clientWidth + 1).length)).toBe(0);
  const heads = (await app.getByRole("columnheader").allInnerTexts()).map((h) => h.replace(/\s+/g, " ").trim());
  expect(heads.join(" ")).toMatch(/Days late/);
  // Every column is drawn: none lies beyond the edge, so the footer offers no "more columns".
  await expect(app.locator(".sf-grid-more-button[data-side=end]:not([data-idle])")).toHaveCount(0);
});

test("a table too wide for its room keeps its numbers and dates in view and sends long text behind the scroll", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 900 });
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: "render_surface (list and detail)" }).click();
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await expect(app.locator(".sf-grid-summary")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 60_000 });
  const heads = (await app.getByRole("columnheader").allInnerTexts()).map((h) => h.replace(/\s+/g, " ").trim());
  expect(heads.join(" ")).toMatch(/Days late/);
  expect(heads.join(" ")).not.toMatch(/Description/);
});
