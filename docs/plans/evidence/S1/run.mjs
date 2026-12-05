// The S1 evidence run: a small page calls connectOperations against a running `pnpm serve`, in Chromium, driven by
// the keyboard, at desktop and phone size in light and dark. Run `pnpm build` and `pnpm serve` first, then:
//   node docs/plans/evidence/S1/run.mjs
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

const server = process.env.SURFACES_SERVER ?? "http://127.0.0.1:5220";
const out = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "s1-page-"));
const alias = Object.fromEntries(["client-connect", "data", "proto"].map((name) => [`@surfaces-ui/${name}`, path.join(repo, "packages", name, "dist/index.js")]));
await build({ root: path.join(here, "page"), logLevel: "warn", configFile: false, resolve: { alias }, build: { outDir: out, emptyOutDir: true, target: "esnext" } });
const site = await preview({ root: path.join(here, "page"), configFile: false, logLevel: "warn", build: { outDir: out }, preview: { port: 5298, host: "127.0.0.1", strictPort: true } });
const url = `http://127.0.0.1:5298/?server=${encodeURIComponent(server)}`;

// As `axeViolations` in apps/e2e/tests/helpers.ts: the WCAG 2.2 A and AA tags, and target size.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = async (page) => {
  const all = await new AxeBuilder({ page }).withTags(TAGS).disableRules(["target-size"]).analyze();
  const size = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
  return [...all.violations, ...size.violations].flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};

const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const buttons = ["low", "high", "approve", "changed", "matching", "invalid", "log"];
// How many replies each button adds, so the run waits for the server and not for a clock.
const adds = { low: 2, high: 1, approve: 2, changed: 1, matching: 3, invalid: 2, log: 1 };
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
      const violations = { loaded: await axe(page) };
      const shot = (state) => page.screenshot({ path: path.join(here, `${state}-${size}-${scheme}.png`), fullPage: true });
      const first = size === "desktop" && scheme === "light";
      if (first) await shot("1-loaded");
      let replies = 0;
      const focus = [];
      for (const id of buttons) {
        // Keyboard only: Tab moves to the next button, Enter presses it.
        await page.keyboard.press("Tab");
        focus.push(await page.evaluate(() => document.activeElement?.id));
        await page.keyboard.press("Enter");
        replies += adds[id];
        await page.waitForFunction((n) => document.querySelectorAll("#replies li").length >= n, replies);
        if (id === "low") {
          violations.low = await axe(page);
          if (first) await shot("2-low-done");
        }
        if (id === "high") {
          violations.needsApproval = await axe(page);
          if (first) await shot("3-high-needs-approval");
        }
      }
      violations.done = await axe(page);
      await shot("4-all-replies");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      report.push({
        size,
        scheme,
        focusOrder: focus,
        axe: Object.fromEntries(Object.entries(violations).map(([k, v]) => [k, v.length])),
        axeDetail: Object.values(violations).flat(),
        consoleErrors: errors,
        pageScrollsSideways: overflow,
        replies: await page.locator("#replies li").allTextContents(),
        runLog: await page.locator("#runs li").allTextContents(),
      });
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((resolve) => site.httpServer.close(resolve));
  fs.rmSync(out, { recursive: true, force: true });
}
fs.writeFileSync(path.join(here, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
for (const r of report) console.log(`${r.size} ${r.scheme}: axe ${JSON.stringify(r.axe)}, console errors ${r.consoleErrors.length}, focus ${r.focusOrder.join(" > ")}, sideways scroll ${r.pageScrollsSideways}`);
if (report.some((r) => r.axeDetail.length > 0 || r.consoleErrors.length > 0 || r.pageScrollsSideways || r.focusOrder.join() !== buttons.join())) process.exitCode = 1;
