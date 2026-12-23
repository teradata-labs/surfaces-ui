import { type FrameLocator, type Page, expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// Batch four of the grid, the charts and the Metric, drawn by the real MCP App page in its frame: a wide table, codes as words,
// named colours that match across a chart and a badge, and a Metric's change from the range before the date filter's.

/** Opens the MCP preview and draws one of its sample surfaces; the frame loads again while the host settles, so ask again until it is drawn. */
async function draw(page: Page, sample: string, ready: (app: FrameLocator) => Promise<void>) {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: sample }).click();
    await ready(app);
  }).toPass({ timeout: 60_000 });
  // A frame below the fold is not given frames to draw (a scroll inside it is not heard), so bring it into view, as a person would.
  await page.locator("iframe").scrollIntoViewIfNeeded();
  return app;
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a wide report keeps its first column in view while it scrolls, and a rule's marks are explained under it @phone", async ({ page }, info) => {
  const app = await draw(page, "render_surface (wide report)", async (a) => {
    await expect(a.getByRole("grid", { name: "Cell report" })).toBeVisible({ timeout: 8000 });
    await expect(a.getByRole("list", { name: "What the marks mean" })).toBeVisible({ timeout: 8000 });
  });
  const grid = app.getByRole("grid", { name: "Cell report" });
  // The legend is a list of what each mark means, and describes the grid.
  const legend = app.getByRole("list", { name: "What the marks mean" });
  await expect(legend).toHaveText("Above the 0.8% limit");
  const legendId = await legend.getAttribute("id");
  await expect(grid).toHaveAttribute("aria-describedby", legendId!);
  // A code is read as words.
  await expect(grid.getByText("Urban metro").first()).toBeVisible();
  expect(await app.locator("body").innerText()).not.toContain("URBAN_METRO");
  if (info.project.name === "phone") {
    const scroller = grid;
    const sizes = await scroller.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client + 1);
    // The first column stays where it is while the rest scrolls, and the cue marks the edge.
    const first = grid.locator(".sf-grid-cell[data-pinned]").first();
    const before = await first.evaluate((el) => el.getBoundingClientRect().left);
    await expect(app.locator(".sf-grid-frame").first()).toHaveAttribute("data-more-end", "true");
    await scroller.evaluate((el) => (el.scrollLeft = 400));
    await expect(app.locator(".sf-grid-frame").first()).toHaveAttribute("data-more-start", "true");
    expect(await first.evaluate((el) => el.getBoundingClientRect().left)).toBe(before);
    // A list that scrolls draws the numbers it is read by in the first view, so the call drop column is there again at the start.
    await scroller.evaluate((el) => (el.scrollLeft = 0));
  }
  // A mark sits at the start of its cell, and the digits stay aligned at the end.
  const marked = grid.locator(".sf-grid-cell[data-marked]");
  await expect(marked.first()).toBeVisible();
  const edges = await grid.locator(".sf-grid-row").evaluateAll((rows) => {
    const index = [...document.querySelectorAll(".sf-grid-head")].find((head) => head.textContent?.includes("Call drop"))?.getAttribute("aria-colindex");
    return rows.map((row) => {
      const cell = row.querySelector(`.sf-grid-cell[aria-colindex="${index}"]`);
      if (!cell) return null;
      const text = [...cell.querySelectorAll("*")].reverse().find((el) => el.children.length === 0 && el.textContent?.trim() && !el.closest(".sf-visually-hidden")) ?? cell;
      return Math.round(text.getBoundingClientRect().right);
    });
  });
  const seen = edges.filter((edge): edge is number => edge !== null);
  expect(seen.length).toBeGreaterThan(3);
  expect(new Set(seen).size).toBe(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
});

test("codes are read as words in a filter, a chart and a grid, and the filter still sends the code @phone", async ({ page }) => {
  const app = await draw(page, "render_surface (codes as words)", async (a) => {
    await expect(a.getByRole("grid", { name: "Cells" })).toBeVisible({ timeout: 8000 });
    await expect(a.getByRole("grid", { name: "Cells" }).getByText("Urban metro").first()).toBeVisible({ timeout: 8000 });
  });
  const grid = app.getByRole("grid", { name: "Cells" });
  const text = await app.locator("body").innerText();
  expect(text).not.toMatch(/URBAN_METRO|RURAL_REMOTE|SUBURBAN|HIGHWAY/);
  // Ids with digits are not reworded.
  await expect(grid.getByText("CELL_R1_001")).toBeVisible();
  // The chart's own text reading says the words too.
  expect(await app.locator(".sf-chart").first().innerText()).not.toMatch(/URBAN_METRO|RURAL_REMOTE|HIGHWAY/);
  const select = app.getByLabel("Area type", { exact: true });
  await expect(select.getByRole("option", { name: "Rural remote" })).toHaveCount(1);
  await select.selectOption({ label: "Urban metro" });
  await expect(async () => {
    const areas = await grid.locator(".sf-grid-row").evaluateAll((rows) => rows.map((row) => row.querySelector('.sf-grid-cell[aria-colindex="2"]')?.textContent?.trim()));
    expect(areas.length).toBeGreaterThan(0);
    expect(areas.every((area) => area === "Urban metro")).toBe(true);
  }).toPass({ timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
});

for (const mode of ["light", "dark"] as const) {
  test(`a named colour is one colour in a chart and a badge, in ${mode} @phone`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode });
    const app = await draw(page, "render_surface (tiers)", async (a) => {
      await expect(a.getByText("Gold").first()).toBeVisible({ timeout: 8000 });
      await expect(a.locator(".sf-chart canvas").first()).toBeVisible({ timeout: 8000 });
    });
    // The badge marks' colours are the page's hue tokens (brown, gray and amber), which are what the chart is drawn with.
    const marks = await app.locator(".sf-grid .sf-status").evaluateAll((badges) => {
      const root = getComputedStyle(document.querySelector(".sf-scope") ?? document.documentElement);
      const token = (name: string) => {
        const probe = document.createElement("span");
        probe.style.color = root.getPropertyValue(`--sf-hue-${name}`);
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      return badges.map((badge) => ({ text: badge.textContent?.trim(), mark: getComputedStyle(badge.querySelector(".sf-status-mark")!).backgroundColor, brown: token("brown"), gray: token("gray"), amber: token("amber") }));
    });
    const by = (name: string) => marks.find((mark) => mark.text === name)!;
    expect(by("Bronze").mark).toBe(by("Bronze").brown);
    expect(by("Silver").mark).toBe(by("Silver").gray);
    expect(by("Gold").mark).toBe(by("Gold").amber);
    // And the chart's canvas holds those same colours: a stacked bar has a band of each.
    await expect(async () => {
      const found = await app.locator(".sf-chart canvas").first().evaluate((canvas, wanted) => {
        const c = canvas as HTMLCanvasElement;
        const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        const counts: Record<string, number> = {};
        const keys = new Set(wanted);
        for (let i = 0; i < data.length; i += 4) {
          const key = `rgb(${data[i]}, ${data[i + 1]}, ${data[i + 2]})`;
          if (keys.has(key)) counts[key] = (counts[key] ?? 0) + 1;
        }
        return counts;
      }, [by("Bronze").mark, by("Silver").mark, by("Gold").mark]);
      for (const mark of [by("Bronze").mark, by("Silver").mark, by("Gold").mark]) expect(found[mark] ?? 0).toBeGreaterThan(50);
    }).toPass({ timeout: 15_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page)).toEqual([]);
  });
}

test("a Metric shows its change from the range before the one the date filter picks, and the latest month against the one before on all time @phone", async ({ page }) => {
  const app = await draw(page, "render_surface (change from the range before)", async (a) => {
    await expect(a.getByText("Revenue", { exact: true })).toBeVisible({ timeout: 8000 });
    await expect(a.locator(".sf-metric .sf-a2-stat-value").first()).not.toHaveText("…", { timeout: 8000 });
  });
  const change = app.locator(".sf-metric").first().locator(".sf-metric-change");
  // All time has no range to be before: the line names the latest complete month of the data and the one before (the data ends on 30 April).
  await expect(change.locator("[aria-hidden='true']:not(svg)")).toContainText(/ Apr vs Mar \(/, { timeout: 15_000 });
  await expect(change.locator(".sf-a2-visually-hidden")).toContainText(/, April \(.+\) compared with March \(/);
  const pick = async (from: string, to: string) => {
    await app.getByRole("button", { name: /^Day/ }).click();
    await app.getByRole("radio", { name: "Custom", exact: true }).check();
    await app.getByLabel("From", { exact: true }).fill(from);
    await app.getByLabel("To", { exact: true }).fill(to);
    await page.keyboard.press("Escape");
  };
  // A whole month is compared with the month before it, by name; the line reads and is said in words.
  await pick("2026-03-01", "2026-03-31");
  await expect(change.locator("[aria-hidden='true']:not(svg)")).toContainText(/vs February \(/, { timeout: 15_000 });
  await expect(change.locator(".sf-a2-visually-hidden")).toContainText(/ from .+ in February$/);
  await pick("2026-02-01", "2026-02-28");
  await expect(change.locator("[aria-hidden='true']:not(svg)")).toContainText(/vs January \(/, { timeout: 15_000 });
  await app.getByRole("button", { name: /^Day/ }).click();
  await app.getByRole("radio", { name: "All time", exact: true }).check();
  await expect(change.locator("[aria-hidden='true']:not(svg)")).toContainText(/ Apr vs Mar \(/, { timeout: 15_000 });
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
});

test("charts with no title say what they show, and a field that waits for a choice shows disabled and names it @phone", async ({ page }) => {
  // The frame loads again while the host settles, so every claim is made inside the draw that is asked for again until it holds.
  await draw(page, "render_surface (page defaults)", async (a) => {
    // Neither chart was given a title: each is headed by what it draws, so a reader is never left to guess.
    await expect(a.locator("figcaption.sf-chart-title")).toHaveText(["Orders by channel, split by region", "Orders by region"], { timeout: 8000 });
    // The note waits for a region: it is drawn, disabled, saying what to choose first.
    await expect(a.getByLabel("Note")).toBeDisabled({ timeout: 8000 });
    await expect(a.getByLabel("Note")).toHaveAttribute("placeholder", "Choose region first", { timeout: 8000 });
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
  expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
});
