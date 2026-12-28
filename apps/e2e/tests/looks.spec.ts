import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// The Looks page: one set of views under five looks, with the theme fields that make each (display face, data face,
// chrome, chart tone) as controls. What a field does is read from the page as drawn, since jsdom has no styles.
test("a look changes the figures' face, their box, the table's face and the chart colours, and fits a phone @phone", async ({ page: p }) => {
  await p.goto("/looks/?source=retail");
  const look = p.locator(".look");
  const figure = look.locator(".sf-a2-stat").first();
  const choose = (group: string, option: string) => p.getByRole("radiogroup", { name: group, exact: true }).getByText(option, { exact: true }).click();
  const style = (locator: import("@playwright/test").Locator, name: string) => locator.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), name);
  const request = p.locator("[data-looks-request]");

  // Each look is chosen by a small drawing of itself, in its own theme.
  await expect(p.getByRole("radiogroup", { name: "Look", exact: true }).getByRole("radio")).toHaveCount(5);

  // It opens as a broadsheet: rules for chrome, so a figure has no box, and its number is in the didone.
  await expect(figure.locator(".sf-a2-stat-value")).toHaveText(/\d/, { timeout: 60_000 });
  await expect(request).toContainText('"chrome":"rules"');
  expect(await style(figure, "border-top-width")).toBe("0px");
  expect(await style(figure.locator(".sf-a2-stat-value"), "font-family")).toMatch(/^Didot/);
  // Its label stays in the body face until the data face is the display face.
  expect(await style(figure.locator(".sf-a2-stat-label"), "font-family")).not.toMatch(/Didot/);

  // The log sheet: an outlined cell with no fill, and mono through the label and the table.
  await choose("Look", "Logbook");
  await expect(request).toContainText('"dataFace":"display","chrome":"outlines","chartTone":"ink"');
  await expect(request).toContainText("4 chart colours");
  await expect(figure.locator(".sf-a2-stat-value")).toHaveText(/\d/);
  expect(await style(figure, "border-top-width")).toBe("1px");
  expect(await style(figure, "background-color")).toBe("rgba(0, 0, 0, 0)");
  expect(await style(figure.locator(".sf-a2-stat-label"), "font-family")).toMatch(/monospace/);
  expect(await style(look.locator(".sf-grid"), "font-family")).toMatch(/monospace/);
  // The second chart colour is a grey of the text, not a hue.
  const second = (await style(p.locator(".looks .sf-scope:has(.look)"), "--sf-series-2")).trim();
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(second.slice(at, at + 2), 16));
  expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThan(40);

  // Each field on its own: panes give the figure its fill back, and the full tone its eight colours.
  await choose("Chrome", "Panes");
  await expect(request).toContainText('"chrome":"panes"');
  await expect(figure.locator(".sf-a2-stat-value")).toHaveText(/\d/);
  expect(await style(figure, "background-color")).not.toBe("rgba(0, 0, 0, 0)");
  await choose("Chart tone", "Full");
  await expect(request).toContainText("8 chart colours");
  await choose("Data face", "Body");
  await expect(figure.locator(".sf-a2-stat-value")).toHaveText(/\d/);
  expect(await style(figure.locator(".sf-a2-stat-label"), "font-family")).not.toMatch(/monospace/);

  await p.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(p)).toEqual([]);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
