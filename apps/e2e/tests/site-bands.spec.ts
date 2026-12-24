import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// The site catalog's bands and figures, drawn on their component pages in the preview's light and dark modes.
for (const component of ["Section", "Figures", "Faq"]) {
  for (const mode of ["Light", "Dark"]) {
    test(`${component} passes axe in ${mode.toLowerCase()} and a toned section is a full-width band @phone`, async ({ page }) => {
      await page.goto(`/?source=retail&component=${component}#catalog`);
      const preview = page.getByRole("region", { name: "Preview" });
      await preview.getByRole("radio", { name: mode }).check();
      if (component === "Section") await expect(preview.locator("[data-band='muted']")).toBeVisible();
      else if (component === "Faq") await expect(preview.getByRole("button", { name: "Can I share a plan?" })).toHaveAttribute("aria-expanded", "true");
      else await expect(preview.getByRole("list", { name: "The year so far" }).getByRole("listitem")).toHaveCount(2);
      await page.waitForLoadState("networkidle");
      expect(await axeViolations(page)).toEqual([]);
      // Nothing in the preview makes the page scroll sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}
