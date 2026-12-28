import fs from "node:fs";
import path from "node:path";
import { type Page, type TestInfo, expect } from "@playwright/test";
import { RECIPES_PORT } from "../playwright.config.js";
import { axeViolations, settled } from "./helpers.js";

/**
 * A recipe's own page (apps/recipes/src/<recipe>), in light or dark. `look` checks a state the way every step of a
 * recipe is checked (axe's WCAG 2.2 A and AA rules from the top of the page, no sideways scroll) and, with
 * SURFACES_EVIDENCE_DIR set, saves it as `<recipe>-<step>-<project>-<mode>.png`: the pictures beside each recipe are
 * taken this way.
 */
export async function openRecipe(page: Page, info: TestInfo, recipe: string, mode: "light" | "dark", route = "/") {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(String(error)));
  const evidence = process.env.SURFACES_EVIDENCE_DIR;
  if (evidence) await page.setViewportSize(info.project.name === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 860 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`http://localhost:${RECIPES_PORT}/${recipe}/?mode=${mode}#${route}`);
  const look = async (step: string) => {
    const at = await page.evaluate(() => window.scrollY);
    await page.evaluate(() => window.scrollTo(0, 0));
    // A dialog of another library fades in whatever the motion setting: its words are read once it is fully there.
    await settled(page);
    expect(await axeViolations(page), `${recipe} ${step} ${mode}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${step}: no sideways scroll`).toBeLessThanOrEqual(1);
    if (evidence) {
      fs.mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: path.join(evidence, `${recipe}-${step}-${info.project.name}-${mode}.png`), fullPage: true, scale: "css" });
    }
    await page.evaluate((y) => window.scrollTo(0, y), at);
  };
  /** The shell's announcement of what the last run did. */
  const live = page.locator(".sf-app-live");
  return { look, live, errors };
}

/** Opens the app's navigation where it is folded away (phone width) and goes to one of its items. */
export async function navTo(page: Page, label: string) {
  const nav = page.getByRole("navigation");
  const item = nav.getByRole("button", { name: label, exact: true }).or(nav.getByRole("link", { name: label, exact: true })).first();
  if (!(await item.isVisible())) await page.getByRole("button", { name: /menu|navigation|open/i }).first().click();
  await item.click();
}
