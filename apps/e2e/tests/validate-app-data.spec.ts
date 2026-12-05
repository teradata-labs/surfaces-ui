import path from "node:path";
import { expect, test } from "@playwright/test";

// `validateAppData` against DuckDB in the page: the app `create-surfaces` writes, checked against the retail sample
// as the playground loads it. The modules are the playground's own, imported in the page from its Vite server (the
// library's source by path), so nothing is added to the playground for this.
const ROOT = path.resolve(process.cwd(), "../..");

test("the template's app passes against DuckDB in the page, and four wrong things are four problems", async ({ page }) => {
  await page.goto("/?source=retail");
  await expect(page.locator("main")).toBeVisible();
  const result = await page.evaluate(async (root) => {
    const load = (file: string) => import(/* @vite-ignore */ `/@fs${root}/${file}`);
    const [{ chooseSource }, { validateApp, validateAppData, parseApp }, { analyticsCatalog }, template] = await Promise.all([
      import(/* @vite-ignore */ `${"/src/source.ts"}`),
      load("packages/document/src/index.ts"),
      load("packages/spec/src/analytics.ts"),
      load("packages/create-surfaces/template/src/app.json?import").then((m) => m.default),
    ]);
    const active = await chooseSource();
    await active.prepare("retail");
    let queries = 0;
    const counted = {
      listSources: (request: unknown, options: unknown) => active.dataSource.listSources(request, options),
      execute(request: unknown, options: unknown) {
        queries++;
        return active.dataSource.execute(request, options);
      },
    };
    const check = async (document: unknown) => {
      const { app } = parseApp(document);
      const shape = validateApp(app, analyticsCatalog);
      const started = performance.now();
      const report = await validateAppData(app, analyticsCatalog, counted);
      return { shape, report, ms: Math.round(performance.now() - started) };
    };
    const good = await check(template);
    const again = await check(template);
    const wrong = structuredClone(template);
    const component = (route: string, id: string) => wrong.pages.find((p: { route: string }) => p.route === route).page.components.find((c: { id: string }) => c.id === id);
    component("/", "by-channel").x = "chanel";
    component("/orders/[id]", "lines").sql = "SELECT * FROM order_lines";
    component("/orders", "grid").rowKey = "id";
    component("/", "trend").sourceId = "sales";
    const bad = await check(wrong);
    return { kind: active.kind, good, again, bad, queries };
  }, ROOT);

  expect(result.kind).toBe("browser");
  expect(result.good.shape).toEqual([]);
  expect(result.good.report.problems).toEqual([]);
  expect(result.good.report.skipped).toEqual([]);
  expect(result.good.report.queries).toBe(3);
  console.log(`template app against DuckDB in the page: ${result.good.report.queries} queries, ${result.good.ms} ms the first time, ${result.again.ms} ms the second`);

  const printed = result.bad.report.problems.map((p: { path: string; message: string }) => `${p.path}: ${p.message}`);
  console.log(printed.join("\n"));
  expect(printed).toHaveLength(4);
  expect(printed[0]).toMatch(/^\/pages\/0\/page\/trend\/sourceId: "sales" is not a source\. Sources: /);
  expect(printed[1]).toBe('/pages/0/page/by-channel/x: "chanel" is not a column of this component\'s query. Columns: ordered_at, channel, status, line_amount.');
  expect(printed[2]).toBe('/pages/1/page/grid/rowKey: "id" is not a column of this component\'s query. Columns: order_id, ordered_at, channel, status, store_id.');
  expect(printed[3]).toMatch(/^\/pages\/2\/page\/lines\/sql: The query failed: .*order_lines/);
  // Three statements for the good app, twice, and four for the wrong one (its wrong source is never asked).
  expect(result.queries).toBe(10);
});
