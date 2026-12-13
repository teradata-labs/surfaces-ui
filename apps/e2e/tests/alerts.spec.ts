import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Alerts on the picked model's headline number, kept in the page (the playground's `demoAlerts`) and checked
// against DuckDB there: the list, a check, mute, and an alert tried and saved from the editor.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("an alert list shows what fires, checks one now and mutes it @phone", async ({ page }) => {
  await page.goto("/catalog/AlertList/?source=retail");
  const list = page.locator(".sf-alerts").first();
  await expect(list.getByText("1 alert is firing.")).toBeVisible({ timeout: 60_000 });
  const firing = list.locator(".sf-alerts-item").first();
  await expect(firing).toContainText("! Firing");
  await expect(firing).toContainText("Of the last 12 checks, 4 found it firing.");

  await firing.getByRole("button", { name: /^Check now/ }).click();
  await expect(list.getByRole("status")).toContainText("; it fires above");
  const mute = firing.getByRole("button", { name: /^Mute/ });
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(firing).toContainText("Muted: checked, but nobody is told.");

  await page.evaluate(() => window.scrollTo(0, 0));
  const results = await new AxeBuilder({ page }).include(".sf-alerts").withTags(TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});

test("an alert is tried before it is saved, and says what is missing @phone", async ({ page }) => {
  await page.goto("/catalog/AlertEditor/?source=retail");
  const editor = page.locator(".sf-alert-editor").first();
  await expect(editor.getByRole("heading", { name: "New alert" })).toBeVisible({ timeout: 60_000 });
  await editor.getByLabel(/^Limit/).fill("");
  await editor.getByRole("button", { name: "Save alert" }).click();
  await expect(editor.getByRole("alert")).toContainText("The limit must be a number.");

  await editor.getByLabel(/^Limit/).fill("1000");
  await editor.getByRole("button", { name: "Check now" }).click();
  await expect(editor.getByRole("status")).toContainText("It would be firing now.", { timeout: 60_000 });
  await editor.getByRole("button", { name: "Save alert" }).click();
  await expect(editor.getByRole("status")).toContainText("Saved as version 1.");

  await page.evaluate(() => window.scrollTo(0, 0));
  const results = await new AxeBuilder({ page }).include(".sf-alert-editor").withTags(TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});
