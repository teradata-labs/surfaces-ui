// The S2 evidence run: the sample desk in Chromium, at desktop and phone size, light and dark. Run `pnpm build`
// first, then:
//   node docs/plans/evidence/S2/run.mjs        # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
// It writes the screenshots beside this file and report.json, and exits with an error on any axe violation, console
// error, sideways scroll or focus that is not where it should be.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const repo = path.resolve(here, "../../../..");
const load = async (from, name) => import(pathToFileURL(createRequire(path.join(repo, from, "package.json")).resolve(name)).href);
const { build } = await load("packages/page", "vite");
const playwright = await load("apps/e2e", "@playwright/test");
const chromium = playwright.chromium ?? playwright.default.chromium;
const axeModule = await load("apps/e2e", "@axe-core/playwright");
const AxeBuilder = axeModule.AxeBuilder ?? axeModule.default?.default ?? axeModule.default;

const out = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "s2-desk-"));
await build({ root: path.join(here, "page"), logLevel: "warn", configFile: false, esbuild: { jsx: "automatic" }, build: { outDir: out, emptyOutDir: true, target: "esnext", chunkSizeWarningLimit: 20000 } });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  const file = path.join(out, path.normalize(req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0]));
  if (!file.startsWith(out) || !fs.existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = async (page) => {
  const all = await new AxeBuilder({ page }).withTags(TAGS).disableRules(["target-size"]).analyze();
  const size = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
  return [...all.violations, ...size.violations].flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};
/** What has focus, in words a person would use. */
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "the page";
    const name = el.getAttribute("aria-label") || (el.labels && el.labels[0]?.textContent) || el.textContent || "";
    const where = el.closest("dialog") ? " in the dialog" : "";
    const kind = el.tagName === "MAIN" ? "the page (main)" : el.classList.contains("sf-app-receipt") ? "the receipt" : el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? "box" : el.tagName === "BUTTON" ? "button" : el.tagName.toLowerCase();
    return kind.startsWith("the ") ? kind : `${kind} "${name.replace(/\s+/g, " ").trim().slice(0, 60)}"${where}`;
  });
const live = (page) => page.evaluate(() => document.querySelector(".sf-app-live")?.textContent.trim() ?? "");
const status = (page, column = 3) => page.evaluate((n) => [...document.querySelectorAll(`[role="row"] [role="gridcell"]:nth-child(${n})`)].map((cell) => cell.textContent), column);
const goTo = async (page, route) => {
  await page.evaluate((to) => (window.location.hash = to), route);
  await page.waitForFunction((to) => window.location.hash === `#${to}`, route);
};
/** Moves focus to a control by Tab alone, as a person without a pointer would. */
const tabTo = async (page, name) => {
  await page.evaluate(() => document.querySelector("main").focus());
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((wanted) => document.activeElement?.textContent?.trim() === wanted && document.activeElement.tagName === "BUTTON", name)) return;
  }
  throw new Error(`Tab never reached "${name}".`);
};

const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const report = [];
const browser = await chromium.launch(process.env.SURFACES_CHROMIUM ? { executablePath: process.env.SURFACES_CHROMIUM } : {});
try {
  for (const [size, viewport] of Object.entries(sizes)) {
    for (const scheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      const violations = {};
      const said = {};
      const keyboard = {};
      const shot = async (name) => {
        // A dialog fades in: wait for it, so what is checked and pictured is what a person ends up looking at.
        await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
        violations[name] = await axe(page);
        await page.screenshot({ path: path.join(here, `${name}-${size}-${scheme}.png`) });
      };
      // Each run waits 700 ms on this pass, so a button can be seen working.
      await page.goto(`${base}?delay=700`);
      await page.waitForSelector("body[data-ready=true]");
      await page.waitForFunction(() => document.querySelectorAll('[role="gridcell"]').length > 0);
      await shot("1-list");

      // A ticket: a value the server refuses, beside its field.
      await goTo(page, "/tickets/T-1");
      await page.waitForFunction(() => document.querySelectorAll('[role="gridcell"]').length > 0);
      await page.getByRole("button", { name: "Close ticket" }).click();
      await page.getByText("Resolution is required.").waitFor();
      keyboard.afterFieldError = await focused(page);
      await shot("2-field-error");

      // The button working, then the grid showing the change with no reload.
      await page.getByRole("textbox", { name: /Resolution/ }).fill("New toner cartridge");
      await page.getByRole("button", { name: "Close ticket" }).click();
      await page.getByRole("button", { name: "Close ticket Working…" }).waitFor();
      const workingDisabled = await page.getByRole("button", { name: "Close ticket Working…" }).getAttribute("aria-disabled");
      await shot("3-button-working");
      await page.waitForFunction(() => document.querySelector('[role="row"] [role="gridcell"]:nth-child(3)')?.textContent === "closed");
      said.lowRisk = await live(page);
      await shot("4-button-worked");

      // A run the server refuses.
      await page.getByRole("button", { name: "Escalate" }).click();
      await page.getByRole("alert").filter({ hasText: "You may not run this" }).waitFor();
      await shot("5-refused");

      // A batch over what the list matches: approval naming the rows, then the receipt for a partial run.
      await goTo(page, "/");
      await page.waitForFunction(() => document.querySelectorAll('[role="gridcell"]').length > 0);
      await page.getByRole("button", { name: "Close open tickets" }).click();
      await page.getByRole("dialog").waitFor();
      await shot("6-approval-batch");
      await page.getByRole("dialog").getByRole("button", { name: "Close open tickets" }).click();
      await page.getByRole("region", { name: "Close open tickets" }).first().waitFor();
      said.partial = await live(page);
      keyboard.onReceipt = await focused(page);
      const skipped = await page.locator(".sf-run-skipped li").allTextContents();
      await shot("7-partial-receipt");
      await page.keyboard.press("Tab");
      keyboard.receiptTab = await focused(page);
      await page.keyboard.press("Enter");
      await page.locator(".sf-app-receipt").waitFor({ state: "detached" });
      keyboard.afterReceipt = await focused(page);

      // High risk, by keyboard alone: Tab to the button, Enter, Tab to the action, Enter.
      await goTo(page, "/tickets/T-2");
      await page.waitForFunction(() => document.querySelectorAll('[role="gridcell"]').length > 0);
      await tabTo(page, "Delete ticket");
      const high = { before: await focused(page) };
      await page.keyboard.press("Enter");
      await page.getByRole("dialog", { name: "Delete ticket?" }).waitFor();
      high.dialogOpens = await focused(page);
      await shot("8-approval-high");
      await page.keyboard.press("Tab");
      high.tab = await focused(page);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.location.hash === "#/");
      await page.waitForFunction(() => document.querySelector(".sf-app-live")?.textContent.includes("Deleted"));
      high.after = await focused(page);
      said.highRisk = await live(page);
      keyboard.high = high;

      // Cannot be undone, by keyboard alone: the reason, the typed word, then the action.
      await page.waitForFunction(() => document.querySelectorAll('[role="gridcell"]').length > 0);
      await tabTo(page, "Purge closed tickets");
      const purge = { before: await focused(page) };
      await page.keyboard.press("Enter");
      await page.getByRole("dialog", { name: "Purge closed tickets?" }).waitFor();
      purge.dialogOpens = await focused(page);
      // Straight to the action first: it says what is missing and moves to it.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      purge.threeTabs = await focused(page);
      await page.keyboard.press("Enter");
      purge.pressedTooSoon = { focus: await focused(page), alert: await page.getByRole("dialog").getByRole("alert").textContent() };
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.type("Year end clean-up");
      await page.keyboard.press("Tab");
      await page.keyboard.type("confirm");
      await shot("9-approval-irreversible");
      await page.keyboard.press("Tab");
      purge.cancel = await focused(page);
      await page.keyboard.press("Tab");
      purge.action = await focused(page);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector(".sf-app-live")?.textContent.includes("Purged"));
      await page.getByRole("dialog").waitFor({ state: "detached" });
      purge.after = await focused(page);
      said.irreversible = await live(page);
      keyboard.irreversible = purge;

      // Saying no, by keyboard: Escape.
      await tabTo(page, "Purge closed tickets");
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector(".sf-app-live")?.textContent.includes("Not approved"));
      keyboard.afterEscape = await focused(page);
      said.declined = await live(page);

      // then: navigate goes to what the operation made.
      await page.getByRole("textbox", { name: /New ticket/ }).fill("Monitor flickers");
      await page.getByRole("button", { name: "Add ticket" }).click();
      await page.waitForFunction(() => /^#\/tickets\/T-\d+$/.test(window.location.hash));
      await page.waitForFunction(() => document.querySelector('[role="row"] [role="gridcell"]:nth-child(2)')?.textContent === "Monitor flickers");
      const madeAt = await page.evaluate(() => window.location.hash);
      await shot("10-then-navigate");

      // Where focus must be at each step of the keyboard flows; anything else fails the run.
      const expected = {
        afterFieldError: 'box "Resolution"',
        onReceipt: "the receipt",
        receiptTab: 'button "Continue"',
        afterReceipt: 'button "Close open tickets"',
        "high.before": 'button "Delete ticket"',
        "high.dialogOpens": 'button "Cancel" in the dialog',
        "high.tab": 'button "Delete ticket" in the dialog',
        "high.after": "the page (main)",
        "irreversible.before": 'button "Purge closed tickets"',
        "irreversible.dialogOpens": 'box "Reason (required)" in the dialog',
        "irreversible.threeTabs": 'button "Purge closed tickets" in the dialog',
        "irreversible.pressedTooSoon.focus": 'box "Type “confirm” to go ahead" in the dialog',
        "irreversible.cancel": 'button "Cancel" in the dialog',
        "irreversible.action": 'button "Purge closed tickets" in the dialog',
        "irreversible.after": 'button "Purge closed tickets"',
        afterEscape: 'button "Purge closed tickets"',
      };
      const focusProblems = Object.entries(expected).flatMap(([at, wanted]) => {
        const found = at.split(".").reduce((value, key) => value?.[key], keyboard);
        return found === wanted ? [] : [`focus at ${at}: expected ${wanted}, found ${found}`];
      });
      if (workingDisabled !== "true") focusProblems.push("the working button was not aria-disabled");
      report.push({
        focusProblems,
        size,
        scheme,
        axe: Object.fromEntries(Object.entries(violations).map(([k, v]) => [k, v.length])),
        axeDetail: Object.values(violations).flat(),
        consoleErrors: errors,
        pageScrollsSideways: await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
        liveRegion: said,
        workingButtonAriaDisabled: workingDisabled,
        skipped,
        keyboard,
        thenNavigatedTo: madeAt,
        runLog: await page.evaluate(() => window.desk.runs()),
        ticketsAtEnd: await page.evaluate(() => window.desk.tickets().map((t) => `${t.id} ${t.status}`)),
      });
      await context.close();
    }
  }

  // Press to grid: twenty presses of "Close ticket", each on its own ticket, with no delay added. The clock starts
  // in the page when the button is clicked and stops in the first animation frame in which the grid's status cell
  // reads "closed": the request, the answer, the refresh and the grid's own read and draw.
  const context = await browser.newContext({ viewport: sizes.desktop, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(`${base}?tickets=20`);
  await page.waitForSelector("body[data-ready=true]");
  const times = [];
  for (let i = 1; i <= 20; i++) {
    await goTo(page, `/tickets/T-${i}`);
    await page.waitForFunction((id) => document.querySelector('[role="row"] [role="gridcell"]:nth-child(1)')?.textContent === id && document.querySelector('[role="row"] [role="gridcell"]:nth-child(3)')?.textContent === "open", `T-${i}`);
    await page.getByRole("textbox", { name: /Resolution/ }).fill("Fixed");
    times.push(
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Close ticket");
            const start = performance.now();
            const look = () => (document.querySelector('[role="row"] [role="gridcell"]:nth-child(3)')?.textContent === "closed" ? resolve(performance.now() - start) : requestAnimationFrame(look));
            button.click();
            requestAnimationFrame(look);
          }),
      ),
    );
  }
  await context.close();
  const sorted = [...times].sort((a, b) => a - b);
  const timing = { runs: times.length, medianMs: Math.round((sorted[9] + sorted[10]) / 2), worstMs: Math.round(sorted.at(-1)), bestMs: Math.round(sorted[0]), allMs: times.map((t) => Math.round(t)) };
  fs.writeFileSync(path.join(here, "report.json"), `${JSON.stringify({ timing, variants: report }, null, 2)}\n`);
  for (const r of report) console.log(`${r.size} ${r.scheme}: axe ${JSON.stringify(r.axe)}, console errors ${r.consoleErrors.length}, sideways scroll ${r.pageScrollsSideways}`);
  console.log(`press to grid over ${timing.runs} runs: median ${timing.medianMs} ms, worst ${timing.worstMs} ms`);
  console.log(JSON.stringify(report[0].keyboard, null, 2), JSON.stringify(report[0].liveRegion, null, 2));
  if (report.some((r) => r.axeDetail.length > 0 || r.consoleErrors.length > 0 || r.pageScrollsSideways || r.focusProblems.length > 0)) {
    for (const r of report) console.log([...r.axeDetail, ...r.consoleErrors, ...r.focusProblems].join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
