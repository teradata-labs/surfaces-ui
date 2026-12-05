// The S5 evidence run: the sample record desk in Chromium, at desktop and phone size, light and dark. Run
// `pnpm build` first, then:
//   node docs/plans/evidence/S5/run.mjs        # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
// It writes the screenshots beside this file, report.json, prompt-sizes.json and server-render.html, and exits with
// an error on any axe violation, console error, sideways scroll, or focus that is not where it should be.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const repo = path.resolve(here, "../../../..");
const from = (pkg) => createRequire(path.join(repo, pkg, "package.json"));
const load = async (pkg, name) => import(pathToFileURL(from(pkg).resolve(name)).href);
const { build } = await load("packages/page", "vite");
const playwright = await load("apps/e2e", "@playwright/test");
const chromium = playwright.chromium ?? playwright.default.chromium;
const axeModule = await load("apps/e2e", "@axe-core/playwright");
const AxeBuilder = axeModule.AxeBuilder ?? axeModule.default?.default ?? axeModule.default;

// --- Prompt sizes, by an estimate: the count of words and symbols (`\w+` runs and single other characters). The
// repository's own figures (docs/plans/app-documents.md) are "a word-and-symbol estimate, not a tokenizer", and no
// function for it is kept in the repository, so this one is written here. "Before" was measured the same way on main
// (25f63a6) before this work, and is kept in prompt-sizes-before.json.
const spec = await import(pathToFileURL(path.join(repo, "packages/spec/dist/index.js")).href);
const estimate = (text) => (text.match(/\w+|[^\s\w]/g) ?? []).length;
const size = (text) => ({ chars: text.length, estimate: estimate(text) });
const before = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(here, "prompt-sizes-before.json"), "utf8")).map((row) => [row.name, { chars: row.chars, estimate: row.estimate }]));
const { analyticsCatalog, appCatalog, basicsCatalog, catalogPrompt, surfaceAgentPrompt, appAgentPrompt, commonAnalyticsComponents } = spec;
const trimmed = { components: commonAnalyticsComponents };
const after = {
  "catalogPrompt(analytics) full": size(catalogPrompt(analyticsCatalog)),
  "catalogPrompt(analytics) trimmed": size(catalogPrompt(analyticsCatalog, trimmed)),
  "surfaceAgentPrompt(analytics) full": size(surfaceAgentPrompt(analyticsCatalog)),
  "surfaceAgentPrompt(analytics) trimmed": size(surfaceAgentPrompt(analyticsCatalog, trimmed)),
  "appAgentPrompt(analytics) full": size(appAgentPrompt(analyticsCatalog)),
  "appAgentPrompt(analytics) trimmed": size(appAgentPrompt(analyticsCatalog, trimmed)),
  "catalogPrompt(basics)": size(catalogPrompt(basicsCatalog)),
  "appAgentPrompt(basics)": size(appAgentPrompt(basicsCatalog)),
  "catalogPrompt(app)": size(catalogPrompt(appCatalog)),
  "appAgentPrompt(app)": size(appAgentPrompt(appCatalog)),
};
const promptSizes = Object.entries(after).map(([name, now]) => ({ name, before: before[name] ?? null, after: now, ...(before[name] ? { added: now.estimate - before[name].estimate } : {}) }));
fs.writeFileSync(path.join(here, "prompt-sizes.json"), `${JSON.stringify(promptSizes, null, 2)}\n`);

// --- The form's HTML from a server render: no effects run, so what is here is what a first paint has.
{
  const React = await load("packages/components", "react");
  const { renderToString } = await load("packages/components", "react-dom/server");
  const components = await import(pathToFileURL(path.join(repo, "packages/components/dist/index.js")).href);
  const data = await import(pathToFileURL(path.join(repo, "packages/data/dist/index.js")).href);
  const operations = data.memoryOperations({
    operations: [
      {
        id: "update-ticket",
        effect: "update",
        args: [
          { name: "id", label: "Ticket", type: "text", required: true },
          { name: "subject", label: "Subject", type: "text", required: true, maxLength: 60 },
          { name: "status", label: "Status", type: "choice", options: ["open", "waiting", "closed"], required: true },
          { name: "assignee", label: "Assignee", type: "text", maxLength: 40 },
          { name: "version", label: "Version", type: "integer", required: true },
        ],
        run: () => ({ affected: 1 }),
      },
    ],
  });
  const definition = (await operations.getOperation({ id: "update-ticket" })).operation;
  const record = { id: "T-1", subject: "Printer offline", status: "open", assignee: "Ana", version: 3 };
  const h = React.createElement ?? React.default.createElement;
  const html = renderToString(h(components.RecordForm, { label: "Ticket", definition, record, sourceId: "memory", sql: "SELECT * FROM tickets", recordKey: { column: "id", value: "T-1" }, version: "version", onSave() {} }));
  const pretty = html.replace(/></g, ">\n<");
  fs.writeFileSync(path.join(here, "server-render.html"), `<!-- renderToString(<RecordForm label="Ticket" definition={…} record={…} … />), written by run.mjs. -->\n${pretty}\n`);
  for (const wanted of ['value="Printer offline"', 'value="Ana"', ">Subject", ">Status", ">Assignee", 'aria-label="Ticket"', "Save"]) if (!html.includes(wanted)) throw new Error(`The server render lacks ${wanted}.`);
}

const out = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "s5-desk-"));
const react = (name) => from("packages/spec").resolve(name);
await build({
  root: path.join(here, "page"),
  logLevel: "warn",
  configFile: false,
  esbuild: { jsx: "automatic" },
  resolve: { alias: [{ find: /^react$/, replacement: react("react") }, { find: /^react\/jsx-runtime$/, replacement: react("react/jsx-runtime") }, { find: /^react-dom\/client$/, replacement: react("react-dom/client") }, { find: /^react-dom$/, replacement: react("react-dom") }], dedupe: ["react", "react-dom"] },
  build: { outDir: out, emptyOutDir: true, target: "esnext", chunkSizeWarningLimit: 20000 },
});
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
  const target = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
  return [...all.violations, ...target.violations].flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};
/** What has focus, in words a person would use. */
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "the page";
    if (el.tagName === "MAIN") return "the page (main)";
    if (el.classList.contains("sf-record-summary")) return "the list of problems";
    const label = el.getAttribute("aria-label") || (el.labels && el.labels[0]?.textContent) || el.textContent || "";
    const kind = el.tagName === "INPUT" && el.type === "radio" ? "choice" : el.tagName === "INPUT" || el.tagName === "TEXTAREA" ? "box" : el.tagName === "BUTTON" ? "button" : el.tagName === "A" ? "link" : el.tagName.toLowerCase();
    const where = el.closest("dialog") ? " in the dialog" : "";
    return `${kind} "${label.replace(/\(required\)/, "").replace(/\s+/g, " ").trim().slice(0, 70)}"${where}`;
  });
const live = (page) => page.evaluate(() => document.querySelector(".sf-app-live")?.textContent.trim() ?? "");
const formSays = (page) => page.evaluate(() => [...document.querySelectorAll(".sf-record .sf-form-actions p")].map((p) => p.textContent.trim()).filter(Boolean).join(" "));
const goTo = async (page, route) => {
  await page.evaluate((to) => (window.location.hash = to), route);
  await page.waitForFunction((to) => window.location.hash === `#${to}`, route);
};
const subject = (page) => page.getByRole("textbox", { name: /Subject/ });
const tickets = (page) => page.evaluate(() => window.desk.tickets());
/** Moves focus forward by Tab alone until it is on what is wanted, as a person without a pointer would. */
const tabTo = async (page, wanted) => {
  for (let i = 0; i < 40; i++) {
    if ((await focused(page)) === wanted) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${wanted}; focus is on ${await focused(page)}.`);
};

const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const report = [];
const browser = await chromium.launch(process.env.SURFACES_CHROMIUM ? { executablePath: process.env.SURFACES_CHROMIUM } : {});
try {
  for (const [sizeName, viewport] of Object.entries(sizes)) {
    for (const scheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      const violations = {};
      const said = {};
      const checks = [];
      const expect = (what, found, wanted) => found !== wanted && checks.push(`${what}: expected ${JSON.stringify(wanted)}, found ${JSON.stringify(found)}`);
      const shot = async (name) => {
        // A dialog fades in: wait for it, so what is checked and pictured is what a person ends up looking at.
        await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
        violations[name] = await axe(page);
        await page.screenshot({ path: path.join(here, `${name}-${sizeName}-${scheme}.png`) });
      };
      // Each save waits 700 ms on this pass, so the button can be seen saving.
      await page.goto(`${base}?delay=700#/tickets/T-1/view`);
      await page.waitForSelector("body[data-ready=true]");

      // 1. Read mode: the record as a description list, with Edit.
      await page.getByRole("button", { name: "Edit" }).waitFor();
      await page.getByRole("heading", { name: "T-1: Printer offline" }).waitFor();
      await shot("1-read");

      // 2. Edit mode: the page reads its record once (the heading and the line under it), and the form shows it.
      await goTo(page, "/tickets/T-1");
      await subject(page).waitFor();
      await page.getByText("Assigned to Ana, version 3.").waitFor();
      expect("the subject in its box", await subject(page).inputValue(), "Printer offline");
      await shot("2-edit");

      // 3. A field the server refuses: its own rule, said beside the field, which takes focus.
      await subject(page).fill("VPN drops at noon");
      await page.getByRole("button", { name: "Save" }).click();
      await page.getByText("Another ticket already has this subject.").waitFor();
      expect("focus after one refused field", await focused(page), 'box "Subject"');
      expect("aria-invalid on the refused field", await subject(page).getAttribute("aria-invalid"), "true");
      expect("the error is tied to its field", await page.evaluate(() => document.getElementById(document.activeElement.getAttribute("aria-describedby").split(" ").pop())?.textContent), "Another ticket already has this subject.");
      said.oneField = await formSays(page);
      await shot("3-field-error");

      // 4. Several wrong at once: the list above the fields, with a link to each; nothing is sent.
      const runsBefore = (await page.evaluate(() => window.desk.runs())).length;
      await subject(page).fill("");
      await page.getByRole("radio", { name: "closed" }).check();
      await page.getByRole("button", { name: "Save" }).click();
      await page.getByRole("group", { name: "There are 2 problems" }).waitFor();
      expect("focus after several errors", await focused(page), "the list of problems");
      expect("nothing was sent while fields were wrong", (await page.evaluate(() => window.desk.runs())).length, runsBefore);
      said.severalFields = await formSays(page);
      await shot("4-error-summary");
      await page.getByRole("link", { name: "Resolution: Resolution is required." }).click();
      expect("focus after a link in the list", await focused(page), 'box "Resolution"');

      // 5 and 6. Fixed, then saving and saved.
      await subject(page).fill("Printer on fire");
      await page.getByRole("radio", { name: "open" }).check();
      await page.getByRole("button", { name: "Save" }).click();
      const saving = page.getByRole("button", { name: "Saving…" });
      await saving.waitFor();
      expect("Save is aria-disabled while saving", await saving.getAttribute("aria-disabled"), "true");
      expect("Save is not disabled while saving", await saving.evaluate((button) => button.disabled), false);
      await shot("5-saving");
      await page.getByRole("heading", { name: "T-1: Printer on fire" }).waitFor();
      await page.getByText("Assigned to Ana, version 4.").waitFor();
      said.saved = await live(page);
      said.savedInForm = await formSays(page);
      expect("the form's own live region is quiet when the shell says it", await page.evaluate(() => document.querySelector(".sf-record [role=status]").textContent), "");
      await shot("6-saved");

      // 7. Stale: someone else changes the ticket; the save is refused and the draft kept. Read again, compare, save.
      await page.evaluate(() => window.desk.touch("T-1", "Cy"));
      await subject(page).fill("Printer replaced");
      await page.getByRole("button", { name: "Save" }).click();
      const stale = page.getByRole("alert").filter({ hasText: "Someone else changed this ticket" });
      await stale.waitFor();
      expect("the draft is kept when stale", await subject(page).inputValue(), "Printer replaced");
      expect("nothing was written by the stale save", (await tickets(page))[0].subject, "Printer on fire");
      await shot("7-stale");
      await stale.getByRole("button", { name: "Read it again" }).click();
      await page.getByText("Saved now: Printer on fire.").waitFor();
      expect("the other person's change is shown", await page.getByRole("textbox", { name: /Assignee/ }).inputValue(), "Cy");
      expect("the draft is kept after reading again", await subject(page).inputValue(), "Printer replaced");
      await shot("7b-read-again");
      await page.getByRole("button", { name: "Save" }).click();
      await page.getByRole("heading", { name: "T-1: Printer replaced" }).waitFor();
      expect("the second save went through", JSON.stringify((({ subject: s, assignee, version }) => ({ s, assignee, version }))((await tickets(page))[0])), JSON.stringify({ s: "Printer replaced", assignee: "Cy", version: 6 }));

      // 8. Not found: in place of the page (its record), and in place of a form that reads its own.
      await goTo(page, "/tickets/T-404");
      await page.getByText("There is no record at /tickets/T-404.").waitFor();
      await shot("8-not-found");
      await goTo(page, "/tickets/T-404/view");
      await page.getByText("This Ticket was not found. It may have been removed.").waitFor();
      await shot("8b-not-found-in-form");

      // 9. Leaving with changes: asked first. Stay keeps the page and the draft; Leave goes.
      await goTo(page, "/tickets/T-2");
      await subject(page).waitFor();
      await subject(page).fill("Half typed");
      await page.getByRole("link", { name: "All tickets" }).click();
      const dialog = page.getByRole("dialog", { name: "Leave without saving?" });
      await dialog.waitFor();
      expect("focus when the question opens", await focused(page), 'button "Stay" in the dialog');
      await shot("9-leave-prompt");
      await page.keyboard.press("Enter");
      await dialog.waitFor({ state: "detached" });
      expect("Stay keeps the page", await page.evaluate(() => window.location.hash), "#/tickets/T-2");
      expect("Stay keeps the draft", await subject(page).inputValue(), "Half typed");
      expect("focus goes back to the link", await focused(page), 'link "All tickets"');
      await page.keyboard.press("Enter");
      await dialog.waitFor();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.location.hash === "#/");
      expect("nothing was saved by leaving", (await tickets(page))[1].subject, "VPN drops at noon");

      // 10. A new record: created, and the app moves to its page.
      await goTo(page, "/new");
      await subject(page).fill("Coffee machine");
      await shot("10-new");
      await page.getByRole("button", { name: "Add ticket" }).click();
      await page.waitForFunction(() => /^#\/tickets\/T-\d+$/.test(window.location.hash));
      await page.getByRole("heading", { name: "T-4: Coffee machine" }).waitFor();
      const madeAt = await page.evaluate(() => window.location.hash);
      await shot("10b-new-arrived");
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      const runLog = await page.evaluate(() => window.desk.runs());

      // The keyboard alone, on a fresh page with no delay: fill, fail, fix and save with no pointer.
      await page.goto(`${base}#/tickets/T-3`);
      await page.reload();
      await page.waitForSelector("body[data-ready=true]");
      await subject(page).waitFor();
      const keys = {};
      await page.evaluate(() => document.querySelector("main").focus());
      await tabTo(page, 'box "Subject"');
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("VPN drops at noon");
      // Fail: Enter in a field saves; the server refuses the subject and focus stays on it, with the reason tied to it.
      await page.keyboard.press("Enter");
      await page.getByText("Another ticket already has this subject.").waitFor();
      keys.afterRefusedField = await focused(page);
      // Fail again, with two things wrong: no subject, and closed with no resolution.
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Tab");
      keys.statusGroup = await focused(page);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      keys.statusChosen = await focused(page);
      await page.keyboard.press("Enter");
      await page.getByRole("group", { name: "There are 2 problems" }).waitFor();
      keys.afterSeveral = await focused(page);
      await page.keyboard.press("Tab");
      keys.firstLink = await focused(page);
      await page.keyboard.press("Enter");
      keys.afterLink = await focused(page);
      // Fix: a subject, a resolution, an assignee; then Tab to Save and press it.
      await page.keyboard.type("Badge reader, door 2");
      await tabTo(page, 'box "Assignee"');
      await page.keyboard.type("Ana");
      await page.keyboard.press("Tab");
      keys.resolution = await focused(page);
      await page.keyboard.type("Replaced the reader");
      await page.keyboard.press("Tab");
      keys.save = await focused(page);
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { name: "T-3: Badge reader, door 2" }).waitFor();
      await page.waitForFunction(() => document.querySelector(".sf-app-live")?.textContent.includes("Saved T-3."));
      keys.afterSave = await focused(page);
      keys.saved = (({ subject: s, status, assignee, resolution, version }) => ({ subject: s, status, assignee, resolution, version }))((await tickets(page))[2]);
      const expected = {
        afterRefusedField: 'box "Subject"',
        statusGroup: 'choice "open"',
        statusChosen: 'choice "closed"',
        afterSeveral: "the list of problems",
        firstLink: 'link "Subject: Subject is required."',
        afterLink: 'box "Subject"',
        resolution: 'box "Resolution"',
        save: 'button "Save"',
        afterSave: 'button "Save"',
      };
      for (const [at, wanted] of Object.entries(expected)) expect(`keyboard, ${at}`, keys[at], wanted);
      expect("keyboard, what was saved", JSON.stringify(keys.saved), JSON.stringify({ subject: "Badge reader, door 2", status: "closed", assignee: "Ana", resolution: "Replaced the reader", version: 2 }));

      report.push({
        size: sizeName,
        scheme,
        axe: Object.fromEntries(Object.entries(violations).map(([k, v]) => [k, v.length])),
        axeDetail: Object.values(violations).flat(),
        consoleErrors: errors,
        pageScrollsSideways: sideways,
        problems: checks,
        said,
        keyboard: keys,
        thenNavigatedTo: madeAt,
        runLog,
      });
      await context.close();
    }
  }
  fs.writeFileSync(path.join(here, "report.json"), `${JSON.stringify({ promptSizes, variants: report }, null, 2)}\n`);
  for (const r of report) console.log(`${r.size} ${r.scheme}: axe ${JSON.stringify(r.axe)}, console errors ${r.consoleErrors.length}, sideways scroll ${r.pageScrollsSideways}, checks failed ${r.problems.length}`);
  console.log(JSON.stringify(report[0].keyboard, null, 2), JSON.stringify(report[0].said, null, 2));
  console.table(promptSizes.map((row) => ({ prompt: row.name, before: row.before?.estimate ?? "–", after: row.after.estimate, added: row.added ?? "–" })));
  if (report.some((r) => r.axeDetail.length > 0 || r.consoleErrors.length > 0 || r.pageScrollsSideways || r.problems.length > 0)) {
    for (const r of report) console.log([...r.axeDetail, ...r.consoleErrors, ...r.problems].join("\n"));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
