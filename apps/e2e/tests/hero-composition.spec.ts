import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { presets, themeCss } from "@surfaces-ui/tokens";

// A hero's title, its actions and the figures beside it, drawn from the library's own markup and styles. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const css = readFileSync(join(root, "packages", "components", "dist", "styles.css"), "utf8");

const figures = (count: number) => {
  const items = [["$115.3M", "late value"], ["121", "on hold"], ["38 days", "average delay"], ["6", "plants"]].slice(0, count);
  return `<div class="sf-site-figures" data-cards=""><ul class="sf-site-figures-list" aria-label="Today" data-count="${count}">${items.map(([v, l]) => `<li class="sf-site-figure" style="--sf-chars:${v!.length}"><span class="sf-site-figure-value">${v}</span><span class="sf-site-figure-label">${l}</span></li>`).join("")}</ul></div>`;
};

const hero = (title: string, { count = 0, actions = 1, layout = "", lead = "Partwatch follows every order line from supplier to the line and warns your buyers while there is still time to act." }: { count?: number; actions?: number; layout?: string; lead?: string } = {}) => {
  const buttons = `<div class="sf-site-actions"><button type="button" class="sf-button" data-variant="primary">Book a demo</button>${actions > 1 ? '<button type="button" class="sf-button">See how it works</button>' : ""}</div>`;
  const words = `<p class="sf-site-eyebrow">Early warning</p><h1 class="sf-site-hero-title" style="--sf-chars:${title.length}">${title}</h1><p class="sf-site-lead">${lead}</p>`;
  const body = count
    ? `<div class="sf-site-hero-split"><div class="sf-site-hero-text">${words}</div>${buttons}<div class="sf-site-hero-aside">${figures(count)}</div></div>`
    : `${words}${buttons}`;
  return `<div class="sf-surface sf-container" ${layout}><section class="sf-site-hero" data-align="start" ${count ? 'data-aside=""' : ""}>${body}</section></div>`;
};

async function open(page: Page, html: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.setContent(`<!doctype html><style>${themeCss(presets[0]!)}</style><style>${css}</style><body style="margin:0">${html}</body>`);
}

const rect = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });
const size = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));

const long = "Know which engine parts will be late before they stop the whole assembly line";
const short = "Know early";

for (const count of [1, 2, 3, 4]) {
  test(`${count} figure${count > 1 ? "s" : ""} beside a hero's words are a panel as tall as the words and buttons, filling its half`, async ({ page }) => {
    await open(page, hero("Know which engine parts will slip before the line does", { count }), 1280);
    const panel = await rect(page, ".sf-site-hero-aside");
    const text = await rect(page, ".sf-site-hero-text");
    const buttons = await rect(page, ".sf-site-actions");
    const split = await rect(page, ".sf-site-hero-split");
    // As tall as the title, lead and buttons together, from the top of the words to the foot of the buttons.
    expect(Math.abs(panel.top - text.top)).toBeLessThan(2);
    expect(Math.abs(panel.bottom - buttons.bottom)).toBeLessThan(2);
    expect(panel.height).toBeGreaterThanOrEqual((buttons.bottom - text.top) - 2);
    // Two fifths of the hero (a half of the composition, not a small card), at the end of the line.
    expect(panel.width / split.width).toBeGreaterThan(0.36);
    expect(panel.width / split.width).toBeLessThan(0.44);
    expect(Math.abs(panel.right - split.right)).toBeLessThan(1);
    // Each figure is inside the panel and the figures share its height between them.
    const boxes = await page.locator(".sf-site-hero-aside .sf-site-figure").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
    expect(boxes).toHaveLength(count);
    for (const b of boxes) {
      expect(b.top).toBeGreaterThanOrEqual(panel.top - 1);
      expect(b.bottom).toBeLessThanOrEqual(panel.bottom + 1);
      expect(b.left).toBeGreaterThanOrEqual(panel.left);
      expect(b.right).toBeLessThanOrEqual(panel.right);
    }
    const rows = [...new Set(boxes.map((b) => Math.round(b.top)))];
    const covered = rows.length * (boxes[0]!.bottom - boxes[0]!.top);
    expect(covered).toBeGreaterThan(panel.height * 0.8);
    // The figures are set larger than body text, and not clipped.
    expect(await size(page, ".sf-site-hero-aside .sf-site-figure-value")).toBeGreaterThanOrEqual(40);
  });

  test(`${count} figure${count > 1 ? "s" : ""} stack under the words when the hero is narrow, as wide as it is`, async ({ page }) => {
    await open(page, hero("Know which engine parts will slip before the line does", { count }), 560);
    const panel = await rect(page, ".sf-site-hero-aside");
    const buttons = await rect(page, ".sf-site-actions");
    const split = await rect(page, ".sf-site-hero-split");
    expect(panel.top).toBeGreaterThanOrEqual(buttons.bottom - 1);
    expect(panel.width).toBeGreaterThan(split.width - 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("a hero with a short title and lead still gives its aside two fifths of the hero", async ({ page }) => {
  await open(page, hero(short, { count: 2, lead: "Early." }), 1280);
  const panel = await rect(page, ".sf-site-hero-aside");
  const whole = await rect(page, ".sf-site-hero");
  expect(panel.width / whole.width).toBeGreaterThan(0.36);
  expect(Math.abs(panel.right - whole.right)).toBeLessThan(1);
});

test("a hero's main button is larger than a toolbar's, and a second action is an outline", async ({ page }) => {
  await open(page, `<button type="button" class="sf-button" data-variant="primary" id="bar">Book a demo</button>${hero(short, { actions: 2 })}`, 1280);
  const bar = await rect(page, "#bar");
  const primary = await rect(page, ".sf-site-actions .sf-button:first-child");
  const second = await rect(page, ".sf-site-actions .sf-button:nth-child(2)");
  expect(primary.height).toBeGreaterThanOrEqual(bar.height * 1.5);
  expect(primary.height).toBeGreaterThanOrEqual(56);
  expect(primary.width).toBeGreaterThanOrEqual(168);
  expect(Math.abs(second.height - primary.height)).toBeLessThan(1);
  const fills = await page.locator(".sf-site-actions .sf-button").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(fills[1]).toBe("rgba(0, 0, 0, 0)");
  expect(fills[0]).not.toBe("rgba(0, 0, 0, 0)");
});

test("the first action with no variant is drawn in the accent, since the first action is the primary one", async ({ page }) => {
  await open(page, `<button type="button" class="sf-button" data-variant="primary" id="ref">Ref</button>${hero(short).replace(' data-variant="primary"', "")}`, 1280);
  const fill = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await fill(".sf-site-actions .sf-button")).toBe(await fill("#ref"));
});

for (const [name, layout] of [["a page", ""], ["a landing page", 'data-layout="landing"']] as const) {
  test(`${name}'s headline is set smaller the longer it is, and a long one never runs past four lines`, async ({ page }) => {
    await open(page, hero(short, { layout }), 1280);
    const shortSize = await size(page, ".sf-site-hero-title");
    await open(page, hero(long, { layout }), 1280);
    const longSize = await size(page, ".sf-site-hero-title");
    expect(longSize).toBeLessThan(shortSize);
    const title = await rect(page, ".sf-site-hero-title");
    const lines = Math.round(title.height / (longSize * 1.1));
    expect(lines).toBeLessThanOrEqual(4);
    // Not a wall: under 90 px on a wide page, and never past the middle of the hero's height at 1280 x 900.
    expect(longSize).toBeLessThanOrEqual(90);
    expect(title.bottom).toBeLessThan(450);
  });

  test(`${name}'s headline beside figures stays in its column however long it is`, async ({ page }) => {
    await open(page, hero(long, { count: 2, layout }), 1280);
    const title = await rect(page, ".sf-site-hero-title");
    const panel = await rect(page, ".sf-site-hero-aside");
    expect(title.right).toBeLessThanOrEqual(panel.left);
    expect(await size(page, ".sf-site-hero-title")).toBeLessThanOrEqual(72);
  });
}

test("the headline follows the width of its hero down to a phone", async ({ page }) => {
  await open(page, hero(long), 1280);
  const wide = await size(page, ".sf-site-hero-title");
  await open(page, hero(long), 390);
  const phone = await size(page, ".sf-site-hero-title");
  expect(phone).toBeLessThan(wide);
  expect(phone).toBeGreaterThanOrEqual(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
