import { type Locator, type Page, expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// Batch six: charts that print their values and mark what matters, and column names read as words. Each chart is a named
// example on the Chart component's page, over rows written in the query. Where a test asks what a canvas drew, it asks
// ECharts' own display list (the texts and where they sit), since the canvas has no DOM.

const echartsAt = new WeakMap<Page, string>();

/** Opens the Chart component's page on one of its named examples and waits for its canvas to be drawn. */
async function chartExample(page: Page, example: string) {
  // The address the page loaded ECharts from, as the browser was served it: Vite puts a version in it that changes with its cache.
  page.on("response", (response) => {
    if (/echarts_core\.js/.test(response.url())) echartsAt.set(page, response.url());
  });
  await page.goto("/?source=retail&component=Chart#catalog");
  const preview = page.getByRole("region", { name: "Preview" });
  await page.getByLabel("Example").selectOption(example);
  const figure = preview.locator("figure.sf-chart");
  await expect(figure.locator("canvas").first()).toBeVisible();
  await expect(figure).toHaveAttribute("aria-busy", "false");
  // The marks are laid out once the chart has its size, a frame after it is drawn.
  await page.waitForTimeout(800);
  return figure;
}

interface Drawn {
  w: number;
  h: number;
  plot: { x: number; y: number; w: number; h: number } | null;
  texts: { t: string; x0: number; x1: number; y0: number; y1: number }[];
  axisLabels: boolean | undefined;
}

/** What the chart in `figure` drew: every text with where it sits, and the plot, read from ECharts' display list. */
async function drawn(page: Page, figure: Locator): Promise<Drawn> {
  const handle = await figure.locator("[_echarts_instance_]").elementHandle();
  const url = echartsAt.get(page);
  if (!url) throw new Error("The page was not seen loading ECharts");
  return page.evaluate(async ([element, url]) => {
    // The module the page draws with: the same instance of ECharts, from the address it was served at.
    const echarts = (await import(/* @vite-ignore */ url as string)) as { getInstanceByDom: (el: Element) => any };
    const chart = echarts.getInstanceByDom(element as Element);
    const apply = (m: number[], x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
    const texts: Drawn["texts"] = [];
    chart.getZr().storage.getDisplayList().forEach((item: any) => {
      const text = item.style?.text;
      if (typeof text !== "string" || text.trim() === "") return;
      const r = item.getBoundingRect();
      const m = item.getComputedTransform?.() ?? [1, 0, 0, 1, 0, 0];
      const corners = [apply(m, r.x, r.y), apply(m, r.x + r.width, r.y), apply(m, r.x, r.y + r.height), apply(m, r.x + r.width, r.y + r.height)];
      texts.push({ t: text, x0: Math.min(...corners.map((c) => c[0]!)), x1: Math.max(...corners.map((c) => c[0]!)), y0: Math.min(...corners.map((c) => c[1]!)), y1: Math.max(...corners.map((c) => c[1]!)) });
    });
    let plot: Drawn["plot"] = null;
    try {
      const r = chart.getModel().getComponent("grid")?.coordinateSystem?.getRect();
      if (r) plot = { x: r.x, y: r.y, w: r.width, h: r.height };
    } catch {
      plot = null;
    }
    const option = chart.getOption();
    return { w: chart.getWidth(), h: chart.getHeight(), plot, texts, axisLabels: option.yAxis?.[0]?.axisLabel?.show } as Drawn;
  }, [handle, url] as const);
}

/** The bars a chart drew, from ECharts' display list: each rectangle with a fill, the part past a line included, and how wide it is. */
async function drawnBars(page: Page, figure: Locator): Promise<{ width: number; height: number }[]> {
  const handle = await figure.locator("[_echarts_instance_]").elementHandle();
  const url = echartsAt.get(page);
  if (!url) throw new Error("The page was not seen loading ECharts");
  return page.evaluate(async ([element, url]) => {
    const echarts = (await import(/* @vite-ignore */ url as string)) as { getInstanceByDom: (el: Element) => any };
    const chart = echarts.getInstanceByDom(element as Element);
    const found: { width: number; height: number }[] = [];
    chart.getZr().storage.getDisplayList().forEach((item: any) => {
      const fill = item.style?.fill;
      const r = item.shape;
      if (item.type === "rect" && r && r.width > 0 && r.height !== 0 && r.width < 200 && fill && fill !== "transparent") found.push({ width: r.width, height: Math.abs(r.height) });
    });
    return found;
  }, [handle, url] as const);
}

const overlap = (a: Drawn["texts"][number], b: Drawn["texts"][number]) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const noClashes = (texts: Drawn["texts"]) => texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => overlap(a, b)).map((b) => `${a.t} / ${b.t}`));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a bar chart prints each bar's value, none overlapping or off the chart, and says its title once @phone", async ({ page }) => {
  const figure = await chartExample(page, "Values on bars");
  const d = await drawn(page, figure);
  const values = d.texts.filter((t) => /^\d+$/.test(t.t) && d.plot && t.x0 >= d.plot.x - 1 && t.y1 <= d.plot.y + d.plot.h + 1);
  expect(values.map((t) => t.t).sort()).toEqual(["120", "40", "72", "95"]);
  expect(noClashes(d.texts)).toEqual([]);
  for (const t of values) {
    expect(t.x0).toBeGreaterThanOrEqual(0);
    expect(t.x1).toBeLessThanOrEqual(d.w);
    expect(t.y0).toBeGreaterThanOrEqual(0);
  }
  // Every bar says its value, so the scale's numbers are gone.
  expect(d.axisLabels).toBe(false);
  // The title is the heading and the name of the image, said once.
  await expect(figure.locator(".sf-chart-title")).toHaveText("Orders by region");
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /^Orders by region: bar chart, 4 categories\. Highest: North, 120\. Lowest: West, 40\.$/);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a funnel is bars with each stage's value and its shares of the first and of the stage before @phone", async ({ page }, info) => {
  const figure = await chartExample(page, "A funnel");
  const d = await drawn(page, figure);
  const words = d.texts.map((t) => t.t).join(" ");
  for (const stage of ["Visited", "Signed up", "Verified", "Subscribed"]) expect(words).toContain(stage);
  for (const value of ["1,240", "620", "410", "150"]) expect(words).toContain(value);
  // What the stage kept: of the first and of the one before, as far as the width allows; never a bare percentage.
  expect(words).toMatch(info.project.name === "phone" ? /(↓|of prev)/ : /50% of first · −50%[\s\S]*33% of first[\s\S]*66% of previous/);
  // The second stage's share of the first is its share of the one before: it says so once.
  if (info.project.name !== "phone") expect(words).not.toMatch(/50% of previous/);
  expect(noClashes(d.texts)).toEqual([]);
  // The table says the same in words.
  await expect(figure.getByRole("table").getByRole("rowheader", { name: "Verified" })).toBeAttached();
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /Biggest drop: /);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a heat map names both ends of its legend and hatches the cell no row fills, and says how many @phone", async ({ page }) => {
  const figure = await chartExample(page, "A heat map with an empty cell");
  const d = await drawn(page, figure);
  const words = d.texts.map((t) => t.t);
  expect(words.some((t) => t.startsWith("Less: 0"))).toBe(true);
  expect(words.some((t) => t.startsWith("More: 120"))).toBe(true);
  await expect(figure.locator("[data-empty-cells]")).toHaveText("Hatched cells have no data: 1 of 6.");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("marks past a reference line are counted in words, and the line's name is clear of the value labels @phone", async ({ page }) => {
  const figure = await chartExample(page, "Marks past a limit");
  await expect(figure.locator("[data-emphasis]")).toHaveText("2 of 4 bars are above the service limit (48).");
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /2 of 4 are above the service limit \(48\): North, East\./);
  const d = await drawn(page, figure);
  const values = d.texts.filter((t) => /^\d+$/.test(t.t) && d.plot && t.x0 >= d.plot.x - 1 && t.x0 < d.plot.x + d.plot.w);
  expect(values.map((t) => t.t).sort()).toEqual(["39", "44", "51", "58"]);
  // The name may be set on two lines where the chart is narrow.
  expect(d.texts.map((t) => t.t).join(" ")).toMatch(/Service\s+limit 48/);
  expect(noClashes(d.texts)).toEqual([]);
  // The scale stays where a line is read against it, and the bars still start at zero.
  expect(d.axisLabels).toBe(true);
  expect(d.texts.some((t) => t.t === "0")).toBe(true);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("months on a heat map are named, never tilted, and each cell carries the bare number with the unit in the legend @phone", async ({ page }) => {
  const figure = await chartExample(page, "A heat map by month");
  const d = await drawn(page, figure);
  const words = d.texts.map((t) => t.t);
  expect(words.some((t) => /^\d{4}-\d{2}/.test(t))).toBe(false);
  expect(words.some((t) => t === "Jan" || t === "Jan\n2025" || /^Jan/.test(t))).toBe(true);
  expect(words.filter((t) => /\bdays\b/.test(t) && !t.startsWith("More") && !t.startsWith("Less") && !t.startsWith("Days"))).toEqual([]);
  expect(words.some((t) => t.startsWith("More:") && t.endsWith("days"))).toBe(true);
  expect(noClashes(d.texts)).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a flow with a long tail gathers its smallest nodes, and no two labels overlap @phone", async ({ page }) => {
  const figure = await chartExample(page, "A flow with a long tail");
  const d = await drawn(page, figure);
  const names = d.texts.map((t) => t.t);
  expect(names.some((t) => t.startsWith("Other"))).toBe(true);
  expect(names.filter((t) => t.startsWith("Source ")).length).toBeLessThanOrEqual(7);
  expect(noClashes(d.texts)).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a flow draws its nodes in the order that crosses the fewest ribbons, in colour, and as tall as its width asks @phone", async ({ page }) => {
  const figure = await chartExample(page, "A tangled flow");
  const handle = await figure.locator("[_echarts_instance_]").elementHandle();
  const url = echartsAt.get(page);
  const crossings = await page.evaluate(async ([element, url]) => {
    const echarts = (await import(/* @vite-ignore */ url as string)) as { getInstanceByDom: (el: Element) => any };
    const chart = echarts.getInstanceByDom(element as Element);
    // The ribbons as drawn: where each of its ends sits in the layout ECharts settled on, and how many pairs of them cross.
    const graph = chart.getModel().getSeriesByIndex(0).getGraph();
    const ends = graph.edges.map((edge: any) => ({ from: edge.node1.getLayout(), to: edge.node2.getLayout() }));
    let count = 0;
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const a = ends[i];
        const b = ends[j];
        if (a.from.x !== b.from.x || a.to.x !== b.to.x || a.from.y === b.from.y || a.to.y === b.to.y) continue;
        if ((a.from.y - b.from.y) * (a.to.y - b.to.y) < 0) count += 1;
      }
    }
    const ribbons = chart.getOption().series[0].links.map((link: any) => link.lineStyle?.color).filter(Boolean);
    return { count, coloured: ribbons.length };
  }, [handle, url] as const);
  expect(crossings.count).toBe(0);
  expect(crossings.coloured).toBeGreaterThan(0);
  const d = await drawn(page, figure);
  expect(noClashes(d.texts)).toEqual([]);
  // A flow is not a thin strip across a wide card: its height follows its width, up to a limit.
  expect(d.h).toBeGreaterThanOrEqual(Math.min(d.w * 0.4, 520) - 1);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a month with no value is not drawn as a bar, and the chart says what it held @phone", async ({ page }) => {
  const figure = await chartExample(page, "A month with no value");
  const d = await drawn(page, figure);
  const words = d.texts.map((t) => t.t);
  expect(words.filter((t) => /null|no value/i.test(t))).toEqual([]);
  expect(words).toEqual(expect.arrayContaining(["Jan", "Feb", "Mar"]));
  await expect(figure.locator(".sf-chart-note")).toContainText("Rows with no month are not drawn (Units: 3,846)");
  expect(await axeViolations(page)).toEqual([]);
});

test("a region with no value is the last bar, named in words and left out of the count of categories @phone", async ({ page }) => {
  const figure = await chartExample(page, "A region with no value");
  const d = await drawn(page, figure);
  const words = d.texts.map((t) => t.t);
  expect(words.filter((t) => /null/i.test(t))).toEqual([]);
  const at = (name: string) => d.texts.find((t) => t.t === name)!.x0;
  expect(at("No value")).toBeGreaterThan(at("North"));
  expect(at("No value")).toBeGreaterThan(at("South"));
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /2 categories/);
  expect(noClashes(d.texts)).toEqual([]);
  expect(await axeViolations(page)).toEqual([]);
});

test("bars of two years past a target are marked in each series, and the earlier year is grey @phone", async ({ page }) => {
  const figure = await chartExample(page, "Two years past a target");
  await expect(figure.locator("[data-emphasis]")).toHaveText("3 of 8 bars are above the target (800).");
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /3 of 8 are above the target \(800\)/);
  const d = await drawn(page, figure);
  expect(noClashes(d.texts)).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("a caption is real text the chart is described by, and a summary adds a factual line @phone", async ({ page }) => {
  const figure = await chartExample(page, "A caption and a summary");
  const caption = figure.locator(".sf-chart-caption");
  await expect(caption).toHaveText("North orders the most; West the least. Highest: North, 120. Lowest: West, 40.");
  const id = await caption.getAttribute("id");
  await expect(figure).toHaveAttribute("aria-describedby", id!);
  // With a caption of the author's own, the factual line is only for a reader who cannot see the chart: it takes no room.
  const unseen = caption.locator(".sf-visually-hidden");
  await expect(unseen).toHaveText("Highest: North, 120. Lowest: West, 40.");
  expect((await unseen.boundingBox())!.width).toBeLessThanOrEqual(1);
  expect(await axeViolations(page)).toEqual([]);
});

test("a year start on a time axis reads month over year, and the first tick carries its year @phone", async ({ page }) => {
  const figure = await chartExample(page, "A year start on the axis");
  const d = await drawn(page, figure);
  const ticks = d.texts.filter((t) => d.plot && t.y0 > d.plot.y + d.plot.h);
  const at = (text: string) => ticks.filter((t) => t.t === text);
  // Nov 2025 ... Apr 2026: the first tick says "Nov" over "2025", and January says "Jan" over "2026".
  expect(at("Nov")).toHaveLength(1);
  expect(at("Jan")).toHaveLength(1);
  const year = (n: string) => at(n)[0]!;
  expect(year("2025").y0).toBeGreaterThan(at("Nov")[0]!.y0);
  expect(Math.abs(year("2025").x0 + (year("2025").x1 - year("2025").x0) / 2 - (at("Nov")[0]!.x0 + (at("Nov")[0]!.x1 - at("Nov")[0]!.x0) / 2))).toBeLessThan(6);
  expect(year("2026").y0).toBeGreaterThan(at("Jan")[0]!.y0);
  // No tick is the bare year in place of a month.
  expect(ticks.map((t) => t.t).filter((t) => /^\d{4}$/.test(t)).sort()).toEqual(["2025", "2026"]);
  expect(noClashes(ticks)).toEqual([]);
});

test("a filter builder and a grid show column names as words, keeping the names in tooltips and menus @phone", async ({ page }) => {
  await page.goto("/?source=retail&component=FilterBar#catalog");
  const preview = page.getByRole("region", { name: "Preview" });
  // The builder is under one quiet button until a person asks for it.
  await preview.getByRole("button", { name: "Filter", exact: true }).click();
  const form = preview.locator(".sf-filter-form");
  await expect(form).toBeVisible();
  await expect(form.locator("select").first().locator("option")).not.toHaveCount(0);
  const options = await form.locator("select").first().locator("option").allTextContents();
  expect(options.length).toBeGreaterThan(2);
  for (const option of options) {
    expect(option).not.toMatch(/_/);
    expect(option).toMatch(/^[A-Z0-9]/);
  }
  await page.goto("/?source=retail&component=DataGrid#catalog");
  const grid = page.getByRole("region", { name: "Preview" }).getByRole("grid").first();
  await expect(grid.getByRole("columnheader").first()).toBeVisible();
  const heads = await grid.getByRole("columnheader").allTextContents();
  for (const head of heads) {
    expect(head).not.toMatch(/_/);
    expect(head).toMatch(/^[A-Z0-9]/);
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await axeViolations(page)).toEqual([]);
});

test("every bar is drawn when only some pass the line, and the key reads as a sentence @phone", async ({ page }) => {
  const figure = await chartExample(page, "Many months past a limit");
  await expect(figure.locator("[data-emphasis]")).toHaveText("4 of 33 months are above the limit (900 days).");
  await expect(figure.getByRole("img")).toHaveAttribute("aria-label", /4 of 33 months are above the limit \(900 days\)/);
  const bars = await drawnBars(page, figure);
  expect(bars.length).toBeGreaterThanOrEqual(33);
  // Thin, but never a hairline.
  for (const bar of bars) expect(bar.width).toBeGreaterThanOrEqual(3);
  expect(await axeViolations(page)).toEqual([]);
});

test("months of one year drawn against another year carry no year under a month @phone", async ({ page }) => {
  const figure = await chartExample(page, "Months split by year, one year short");
  const d = await drawn(page, figure);
  const below = d.texts.filter((t) => d.plot && t.y0 >= d.plot.y + d.plot.h - 1);
  expect(below.map((t) => t.t)).toEqual(expect.arrayContaining(["Jan", "Aug"]));
  expect(below.filter((t) => /20\d\d/.test(t.t))).toEqual([]);
});

test("a few bars are drawn with the width of a bar, not a strand", async ({ page }) => {
  const figure = await chartExample(page, "Few bars");
  const bars = await drawnBars(page, figure);
  expect(bars).toHaveLength(3);
  for (const bar of bars) {
    expect(bar.width).toBeGreaterThan(40);
    expect(bar.width).toBeLessThanOrEqual(96.5);
  }
});

test("a bar chart that is laid out at no width and then given one keeps its bars upright @phone", async ({ page }) => {
  const figure = await chartExample(page, "Values on bars");
  const url = echartsAt.get(page)!;
  const handle = await figure.locator("[_echarts_instance_]").elementHandle();
  await figure.evaluate((el) => ((el.parentElement as HTMLElement).style.display = "none"));
  await page.waitForTimeout(400);
  await figure.evaluate((el) => ((el.parentElement as HTMLElement).style.display = ""));
  await page.waitForTimeout(800);
  const upright = await page.evaluate(
    async ([element, url]) => {
      const echarts = (await import(/* @vite-ignore */ url as string)) as { getInstanceByDom: (el: Element) => any };
      const chart = echarts.getInstanceByDom(element as Element);
      const option = chart.getOption();
      return { width: chart.getWidth(), xAxis: option.xAxis?.[0]?.type, yAxis: option.yAxis?.[0]?.type };
    },
    [handle, url] as const,
  );
  expect(upright.width).toBeGreaterThan(0);
  expect(upright).toMatchObject({ xAxis: "category", yAxis: "value" });
});
