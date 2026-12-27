import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { RECIPES_PORT } from "../playwright.config.js";
import { axeViolations, settled } from "./helpers.js";

// The generate-app recipe's page: a scripted model (fixed replies through the real Anthropic adapter) sends three
// apps. The second is a sound document with a column its table does not have; the data check tells the model, and the
// third is kept and runs. With SURFACES_EVIDENCE_DIR set, each state is saved there as a PNG, light and dark.
const URL = `http://localhost:${RECIPES_PORT}/generate-app/`;
const evidence = process.env.SURFACES_EVIDENCE_DIR;

test("a wrong column goes back to the scripted model, and the corrected app is kept and runs @phone", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(String(error)));
  // The evidence is taken at the sizes the session briefs name; a normal run keeps the project's own.
  if (evidence) await page.setViewportSize(info.project.name === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 800 });
  await page.goto(URL);
  await expect(page.getByText("The model on this page is scripted.")).toBeVisible();

  // By keyboard alone: the button is the page's first stop.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Generate the app" })).toBeFocused();
  await page.keyboard.press("Enter");

  const told = page.getByRole("region", { name: "What the model was told" });
  await expect(told.getByRole("heading", { name: "App 1: sent back with 2 problems" })).toBeVisible();
  await expect(told.getByRole("heading", { name: "App 2: sent back with 1 problem" })).toBeVisible();
  await expect(told.getByText('"lifetime_val" is not a column of this component\'s query. Columns: customer_id, name, segment, lifetime_value.')).toBeVisible();
  await expect(told.getByRole("heading", { name: "App 3: kept" })).toBeVisible();

  // The kept app runs: its list is drawn from the rows.
  const app = page.getByRole("region", { name: "The app that was kept" });
  await expect(app.getByText("Grace")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  for (const scheme of ["light", "dark"] as const) {
    // Reduced motion, so a colour is never read halfway through its change from the other scheme.
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Even a transition cut to nothing ends on the next frame: read before it and the old scheme's accent is still there.
    await settled(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page), scheme).toEqual([]);
    if (evidence) {
      fs.mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: path.join(evidence, `generate-app-corrected-${info.project.name}-${scheme}.png`), fullPage: true, scale: "css" });
    }
  }

  // And the corrected column is what the customer's page totals.
  await app.getByText("Grace").click();
  await expect(app.getByText("5,400")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    // Reduced motion, so a colour is never read halfway through its change from the other scheme.
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Even a transition cut to nothing ends on the next frame: read before it and the old scheme's accent is still there.
    await settled(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page), `customer, ${scheme}`).toEqual([]);
    if (evidence) await page.screenshot({ path: path.join(evidence, `generate-app-customer-${info.project.name}-${scheme}.png`), fullPage: true, scale: "css" });
  }
  expect(errors).toEqual([]);
});
