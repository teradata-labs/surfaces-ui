// The conformance evidence run: a small page runs the suite in Chromium against the in-memory implementations and
// the browser's own localStorage, prints the reports, and is driven by the keyboard, at desktop and phone size in
// light and dark. Run `pnpm build` and `docs/plans/evidence/conformance/collect.sh` first, then:
//   node docs/plans/evidence/conformance/run.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const repo = path.resolve(here, "../../../..");
const load = async (from, name) => import(pathToFileURL(createRequire(path.join(repo, from, "package.json")).resolve(name)).href);
const { build, preview } = await load("apps/playground", "vite");
const playwright = await load("apps/e2e", "@playwright/test");
const chromium = playwright.chromium ?? playwright.default.chromium;
const axeModule = await load("apps/e2e", "@axe-core/playwright");
const AxeBuilder = axeModule.AxeBuilder ?? axeModule.default?.default ?? axeModule.default;

const out = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "conformance-page-"));
const dist = (name, file = "index.js") => path.join(repo, "packages", name, "dist", file);
const alias = [
  { find: "@surfaces-ui/data/conformance", replacement: dist("data", "conformance/index.js") },
  { find: "@surfaces-ui/data", replacement: dist("data") },
  { find: "@surfaces-ui/agent", replacement: dist("agent") },
  { find: "@surfaces-ui/proto", replacement: dist("proto") },
];
await build({ root: path.join(here, "page"), logLevel: "warn", configFile: false, resolve: { alias }, build: { outDir: out, emptyOutDir: true, target: "esnext" } });
const site = await preview({ root: path.join(here, "page"), configFile: false, logLevel: "warn", build: { outDir: out }, preview: { port: 5297, host: "127.0.0.1", strictPort: true } });
const url = "http://127.0.0.1:5297/";

// As `axeViolations` in apps/e2e/tests/helpers.ts: the WCAG 2.2 A and AA tags, and target size.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = async (page) => {
  const all = await new AxeBuilder({ page }).withTags(TAGS).disableRules(["target-size"]).analyze();
  const size = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
  return [...all.violations, ...size.violations].flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};

const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const report = [];
// A machine whose browser is not the one this Playwright downloads names it: SURFACES_CHROMIUM=/path/to/chromium.
const browser = await chromium.launch(process.env.SURFACES_CHROMIUM ? { executablePath: process.env.SURFACES_CHROMIUM } : {});
try {
  for (const [size, viewport] of Object.entries(sizes)) {
    for (const scheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(url);
      await page.waitForSelector("body[data-ready=true]");
      const shot = (state) => page.screenshot({ path: path.join(here, `${state}-${size}-${scheme}.png`), fullPage: true });
      const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.closest("details")?.dataset.subject || document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName);
      const violations = { loaded: await axe(page) };
      const totals = await page.locator("#status").textContent();
      const sections = await page.locator("#reports summary").allTextContents();
      await shot("1-report");

      // Keyboard only. Tab reaches the four buttons in order; Enter on the second shows only what failed.
      const focus = [];
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press("Tab");
        focus.push(await active());
      }
      await page.keyboard.press("Enter");
      const failedShown = await page.locator("#reports details[open] li.failed").count();
      const othersShown = await page.locator("#reports li.passed, #reports li.skipped").count();
      violations.failedOnly = await axe(page);
      await shot("2-failed-only");

      // On to "Skipped", "Run again" (which runs the whole suite again), then the sections: Enter opens the second.
      await page.keyboard.press("Tab");
      focus.push(await active());
      await page.keyboard.press("Enter");
      const skippedShown = await page.locator("#reports li.skipped").count();
      await page.keyboard.press("Tab");
      focus.push(await active());
      await page.keyboard.press("Enter");
      await page.waitForSelector("body[data-ready=false]", { state: "attached", timeout: 2000 }).catch(() => undefined);
      await page.waitForSelector("body[data-ready=true]");
      const again = await page.locator("#status").textContent();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter"); // All checks
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("Tab");
        if (i >= 3) focus.push(await active());
      }
      await page.keyboard.press("Enter");
      const opened = await page.locator("#reports details").nth(1).evaluate((d) => d.open);
      await page.evaluate(() => window.scrollTo(0, 0));
      violations.opened = await axe(page);
      await shot("3-all-checks-open");
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      report.push({ size, scheme, totals, again, sections, focus, failedShown, othersShown, skippedShown, opened, violations, consoleErrors: errors, sidewaysScroll: sideways });
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => site.httpServer.close(resolve));
  fs.rmSync(out, { recursive: true, force: true });
}

fs.writeFileSync(path.join(here, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
const problems = report.flatMap((r) => [
  ...Object.entries(r.violations).flatMap(([state, list]) => list.map((v) => `${r.size} ${r.scheme} ${state}: axe ${v}`)),
  ...r.consoleErrors.map((e) => `${r.size} ${r.scheme}: console error ${e}`),
  ...(r.sidewaysScroll ? [`${r.size} ${r.scheme}: the page scrolls sideways`] : []),
  ...(r.focus.slice(0, 4).join() === "show-all,show-failed,show-skipped,run-again" ? [] : [`${r.size} ${r.scheme}: focus order ${r.focus.join(", ")}`]),
  ...(r.failedShown > 0 && r.othersShown === 0 ? [] : [`${r.size} ${r.scheme}: "Failed" showed ${r.failedShown} failed and ${r.othersShown} other checks`]),
  ...(r.opened ? [] : [`${r.size} ${r.scheme}: Enter did not open the second section`]),
  ...(r.totals === r.again ? [] : [`${r.size} ${r.scheme}: a second run gave different totals`]),
]);
for (const r of report) console.log(`${r.size} ${r.scheme}: ${r.totals} axe ${Object.values(r.violations).map((v) => v.length).join("/")}, console errors ${r.consoleErrors.length}`);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
