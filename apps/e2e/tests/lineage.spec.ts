import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Column-level lineage over the playground's made-up sales pipeline (`demoLineage`): a column chosen with a real
// press, its path lit and said in words, the links as a table, and the same read from the lineage backend.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function check(page: import("@playwright/test").Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const results = await new AxeBuilder({ page }).include(".sf-col-lineage").withTags(TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
}

test("a column's lineage is lit, said in words and listed when it is chosen @phone", async ({ page }) => {
  await page.goto("/catalog/ColumnLineage/?source=retail");
  const lineage = page.locator(".sf-col-lineage").first();
  const reading = lineage.locator(".sf-col-lineage-reading");
  await expect(reading).toContainText("orders_clean.revenue is computed from orders_raw.price and orders_raw.quantity (price * quantity).", { timeout: 60_000 });
  await expect(lineage.locator("path[data-lit]")).toHaveCount(4);
  // The lines end at the columns they join: the first lit line starts at the right edge of orders_raw's price row.
  const price = lineage.getByRole("region", { name: "orders_raw, Source" }).getByRole("button", { name: /^price/ });
  const [row, line] = await Promise.all([price.boundingBox(), lineage.locator("path[data-lit]").first().boundingBox()]);
  expect(Math.abs(row!.x + row!.width - line!.x)).toBeLessThan(3);
  expect(line!.y).toBeGreaterThan(row!.y - 2);
  expect(line!.y).toBeLessThan(row!.y + row!.height);
  await check(page);

  // Another column, by keyboard: the reading follows, and what is off its path is dimmed.
  const status = lineage.getByRole("region", { name: "orders_clean, Table" }).getByRole("button", { name: /^status/ });
  await status.focus();
  await page.keyboard.press("Enter");
  await expect(status).toHaveAttribute("aria-pressed", "true");
  await expect(reading).toContainText("orders_clean.status is copied from orders_raw.status. It chooses the rows behind daily_sales.revenue and daily_sales.orders.");
  await expect(price).toHaveAttribute("data-dim", "");
  await lineage.getByText("3 links in this column's lineage, as a table").click();
  await expect(lineage.getByRole("row")).toHaveCount(4);
  await expect(lineage.getByRole("cell", { name: "status = 'paid'" }).first()).toBeVisible();
  await check(page);

  await lineage.getByRole("button", { name: "Show every column" }).click();
  await expect(lineage.locator("[data-dim]")).toHaveCount(0);
  await expect(reading).toContainText("5 tables, 19 columns and 16 links.");
});

test("a column's lineage is read from the backend, upstream only @phone", async ({ page }) => {
  await page.goto("/catalog/ColumnLineageView/?source=retail");
  const lineage = page.locator(".sf-col-lineage").first();
  await expect(lineage.locator(".sf-col-lineage-reading")).toContainText("daily_sales.revenue is summarised from orders_clean.revenue (SUM(revenue)) and limited to rows chosen by orders_clean.status (status = 'paid').", { timeout: 60_000 });
  await expect(lineage.getByRole("region", { name: /^sales_by_region/ })).toHaveCount(0);
  await expect(lineage.getByRole("region", { name: "orders_raw, Source" }).getByRole("button")).toHaveCount(3);
  await check(page);
});
