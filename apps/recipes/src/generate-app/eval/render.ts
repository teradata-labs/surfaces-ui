import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { formatMetric } from "@surfaces-ui/components";
import { type DataSource, collect, toRows } from "@surfaces-ui/data";
import { type AppDocument, type AppDocumentPage, isSlotPage } from "@surfaces-ui/spec";
import react from "@vitejs/plugin-react";
import { type Browser, type Page, chromium } from "playwright";
import { type ViteDevServer, createServer } from "vite";
import { SOURCE_ID } from "./briefs.js";

/** What one drawn page showed. */
export interface PageCheck {
  route: string;
  /** The address it was opened at: the route with its values filled in. */
  address: string;
  screenshot: string;
  consoleErrors: string[];
  /** Notices drawn in place of a component: a filter with no value yet, a component the catalog refused. */
  notices: string[];
  /** A query that failed, as the data component says it. */
  alerts: string[];
  /** axe WCAG 2.2 A and AA violations, one line each. */
  axe: string[];
}

/** A headline number on a record page, beside what the database gives for the same question. */
export interface FigureCheck {
  label: string;
  shown: string;
  expected: string;
  sql: string;
  matches: boolean;
}

export interface RenderRecord {
  id: string;
  pages: PageCheck[];
  /** Whether pressing a row of a list opened that row's record. */
  rowOpens: "opened" | "did not open" | "no list opens a record";
  /** The record page a row opened, and the key in its address. */
  opened?: { route: string; key: string };
  /** Routes with values that no row led to, so they were not drawn. */
  notReached: string[];
  figures: FigureCheck[];
  /** Why no figure was compared, when none was. */
  noFigure?: string;
  /** True when every page drew with no console error, notice, failed query or axe violation. */
  clean: boolean;
}

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const here = path.dirname(fileURLToPath(import.meta.url));

/** The viewer on a port of its own, serving each app's JSON from `appsDir`. */
export async function startViewer(appsDir: string, port: number): Promise<ViteDevServer> {
  const server = await createServer({
    root: path.join(here, "viewer"),
    configFile: false,
    logLevel: "error",
    server: { port, strictPort: true, host: "127.0.0.1" },
    plugins: [
      react(),
      {
        name: "eval-apps",
        configureServer(vite) {
          vite.middlewares.use("/eval-app", (request, response) => {
            const name = path.basename(decodeURIComponent((request.url ?? "").split("?")[0] ?? ""));
            readFile(path.join(appsDir, name), "utf8").then(
              (body) => response.setHeader("content-type", "application/json").end(body),
              () => {
                response.statusCode = 404;
                response.end("{}");
              },
            );
          });
        },
      },
    ],
  });
  await server.listen();
  return server;
}

/** Chromium: the one Playwright installed, or the one `SURFACES_EVAL_CHROMIUM` names. */
export function launch(): Promise<Browser> {
  const executablePath = process.env.SURFACES_EVAL_CHROMIUM;
  return chromium.launch(executablePath ? { executablePath } : {});
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]') && !!document.querySelector("main"), undefined, { timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

const texts = (page: Page, selector: string) => page.locator(selector).evaluateAll((nodes) => nodes.map((n) => (n.textContent ?? "").trim()).filter(Boolean));

async function axe(page: Page): Promise<string[]> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const found = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return found.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} — ${(n.any[0]?.message ?? n.all[0]?.message ?? v.help).slice(0, 160)}`));
}

type Component = AppDocumentPage["page"]["components"][number] & Record<string, unknown>;

/** The route a list's rows open, when a DataGrid on the page navigates to a route with a value. */
function opensRoute(entry: AppDocumentPage): string | undefined {
  for (const component of entry.page.components as Component[]) {
    if (component.component !== "DataGrid" || typeof component.rowKey !== "string") continue;
    const call = (component.action as { functionCall?: { "@call"?: string; args?: { to?: unknown } } } | undefined)?.functionCall;
    if (call?.["@call"] === "navigate" && typeof call.args?.to === "string" && call.args.to.includes("[")) return call.args.to;
  }
  return undefined;
}

/** A route as a pattern over an address: each `[name]` takes one segment. */
export const routePattern = (route: string) =>
  new RegExp(
    `^${route
      .split("/")
      .map((segment) => (/^\[[^\]]+\]$/.test(segment) ? "([^/?]+)" : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
      .join("/")}(?:\\?.*)?$`,
  );
const literal = (value: string) => (/^-?\d+(\.\d+)?$/.test(value) ? value : `'${value.replaceAll("'", "''")}'`);
const AGGREGATES: Record<string, (column: string | undefined) => string | undefined> = {
  sum: (c) => (c ? `SUM("${c}")` : undefined),
  avg: (c) => (c ? `AVG("${c}")` : undefined),
  min: (c) => (c ? `MIN("${c}")` : undefined),
  max: (c) => (c ? `MAX("${c}")` : undefined),
  count: (c) => (c ? `COUNT("${c}")` : "COUNT(*)"),
  count_distinct: (c) => (c ? `COUNT(DISTINCT "${c}")` : undefined),
};

/**
 * The query that answers what a Metric on a record page asks, written here and not taken from the library's own
 * rewriting: its SQL as a subquery, its filter as a WHERE with the key from the address. Undefined for a Metric this
 * cannot restate (a filter that is not a plain equality, an aggregate with no SQL form here).
 */
export function figureSql(metric: Record<string, unknown>, routeValues: Record<string, string>): string | undefined {
  if (typeof metric.sql !== "string" || typeof metric.aggregate !== "string") return undefined;
  const aggregate = AGGREGATES[metric.aggregate]?.(typeof metric.column === "string" ? metric.column : undefined);
  if (!aggregate) return undefined;
  const where: string[] = [];
  if (metric.filters !== undefined) {
    if (!Array.isArray(metric.filters)) return undefined;
    for (const filter of metric.filters as { column?: unknown; op?: unknown; values?: unknown[] }[]) {
      if (typeof filter.column !== "string" || (filter.op ?? "eq") !== "eq" || filter.values?.length !== 1) return undefined;
      const value = filter.values[0];
      const bound = typeof value === "object" && value !== null ? (value as { "@path"?: unknown })["@path"] : undefined;
      const resolved = typeof bound === "string" ? (bound.startsWith("/@route/") ? routeValues[bound.slice("/@route/".length)] : undefined) : typeof value === "string" || typeof value === "number" ? String(value) : undefined;
      if (resolved === undefined) return undefined;
      where.push(`"${filter.column}" = ${literal(resolved)}`);
    }
  }
  // As a double: a DECIMAL arrives from Arrow as its unscaled integer.
  return `SELECT CAST(${aggregate} AS DOUBLE PRECISION) AS v FROM (${metric.sql.trim().replace(/;$/, "")}) AS t${where.length > 0 ? ` WHERE ${where.join(" AND ")}` : ""}`;
}

export interface RenderOptions {
  id: string;
  /** The viewer's address. */
  viewer: string;
  /** The data server the viewer reads from. */
  server: string;
  /** Where screenshots go, one PNG per page. */
  shots: string;
  /** For the database's own answer to each figure. */
  dataSource: DataSource;
}

/**
 * Draws a kept app in Chromium at 1280 by 860: every route with no value, then the record a row opens. Each page
 * is photographed and checked for console errors, notices, failed queries and axe violations, and each Metric on
 * the record page is compared with a query this file writes and runs itself.
 */
export async function renderApp(browser: Browser, app: AppDocument, options: RenderOptions): Promise<RenderRecord> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, colorScheme: "light", locale: "en-US" });
  const page = await context.newPage();
  let consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
  });
  page.on("pageerror", (error) => consoleErrors.push(`uncaught: ${error.message.slice(0, 300)}`));
  const base = `${options.viewer}/?app=${encodeURIComponent(options.id)}&server=${encodeURIComponent(options.server)}`;
  const pages: PageCheck[] = [];
  const documents = app.pages.filter((entry): entry is AppDocumentPage => !isSlotPage(entry));

  const check = async (route: string, address: string): Promise<PageCheck> => {
    await settle(page);
    const name = `${options.id}--${address.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "home"}.png`;
    const screenshot = path.join(options.shots, name);
    await page.screenshot({ path: screenshot, fullPage: true });
    const result: PageCheck = { route, address, screenshot: name, consoleErrors, notices: await texts(page, ".sf-surface-notice"), alerts: await texts(page, '[role="alert"]'), axe: await axe(page) };
    consoleErrors = [];
    pages.push(result);
    return result;
  };

  try {
    for (const entry of documents.filter((e) => !e.route.includes("["))) {
      await page.goto(`${base}#${entry.route}`);
      // A hash change alone does not reload: make sure the app is on this route before looking.
      await page.evaluate((route) => {
        if (window.location.hash !== `#${route}`) window.location.hash = route;
      }, entry.route);
      await check(entry.route, entry.route);
    }

    let rowOpens: RenderRecord["rowOpens"] = "no list opens a record";
    let opened: RenderRecord["opened"];
    const figures: FigureCheck[] = [];
    let noFigure: string | undefined;
    const list = documents.find((entry) => !entry.route.includes("[") && opensRoute(entry));
    if (list) {
      const target = opensRoute(list)!;
      const pattern = routePattern(target);
      rowOpens = "did not open";
      await page.goto(`${base}#${list.route}`);
      await settle(page);
      const grids = page.locator('[role="grid"]');
      for (let index = 0; index < (await grids.count()) && !opened; index++) {
        const cell = grids.nth(index).locator('[role="row"]:not(.sf-grid-header) [role="gridcell"]').first();
        if ((await cell.count()) === 0) continue;
        await cell.click();
        await page.waitForFunction((source) => new RegExp(source).test(window.location.hash.slice(1)), pattern.source, { timeout: 5_000 }).catch(() => undefined);
        const address = await page.evaluate(() => window.location.hash.slice(1));
        const match = pattern.exec(address);
        if (match) opened = { route: target, key: decodeURIComponent(match[1] ?? "") };
      }
      if (opened) {
        rowOpens = "opened";
        const address = await page.evaluate(() => window.location.hash.slice(1));
        await check(target, address);
        const names = [...target.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!);
        const values = Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(pattern.exec(address)?.[index + 1] ?? "")]));
        const record = documents.find((entry) => entry.route === target);
        const metrics = (record?.page.components as Component[] | undefined)?.filter((c) => c.component === "Metric") ?? [];
        if (metrics.length === 0) noFigure = "The record page has no Metric.";
        for (const metric of metrics) {
          const sql = figureSql(metric, values);
          if (!sql || typeof metric.label !== "string" || metric.sourceId !== SOURCE_ID) continue;
          const rows = toRows((await collect(options.dataSource.execute({ sourceId: SOURCE_ID, query: { baseSql: sql } }))).table);
          const value = rows[0]?.v;
          if (value === null || value === undefined) continue;
          const expected = formatMetric(Number(value), metric.format as Parameters<typeof formatMetric>[1], typeof metric.currency === "string" ? metric.currency : undefined);
          const shown = await page
            .locator(".sf-metric", { has: page.locator(".sf-a2-stat-label", { hasText: metric.label }) })
            .first()
            .locator(".sf-a2-stat-value")
            .textContent({ timeout: 3_000 })
            .catch(() => null);
          figures.push({ label: metric.label, shown: (shown ?? "(not drawn)").trim(), expected, sql, matches: (shown ?? "").trim() === expected });
        }
        if (metrics.length > 0 && figures.length === 0) noFigure = "No Metric on the record page could be restated as a query here.";
      } else noFigure = "No record was opened.";
    } else noFigure = "No list opens a record.";

    const notReached = documents.filter((entry) => entry.route.includes("[") && entry.route !== opened?.route).map((entry) => entry.route);
    const clean = pages.every((p) => p.consoleErrors.length === 0 && p.notices.length === 0 && p.alerts.length === 0 && p.axe.length === 0);
    return { id: options.id, pages, rowOpens, ...(opened ? { opened } : {}), notReached, figures, ...(noFigure ? { noFigure } : {}), clean };
  } finally {
    await context.close();
  }
}
