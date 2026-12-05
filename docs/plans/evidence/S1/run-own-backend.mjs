// The S1 evidence run with no Surfaces server: the own-operations recipe's route handler behind a plain Node
// http server, called from Chromium through the recipe's `Operations` over fetch. Run `pnpm build` first, then:
//   node docs/plans/evidence/S1/run-own-backend.mjs
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const repo = path.resolve(here, "../../../..");
const load = async (from, name) => import(pathToFileURL(createRequire(path.join(repo, from, "package.json")).resolve(name)).href);
const { build, createServer } = await load("apps/recipes", "vite");
const playwright = await load("apps/e2e", "@playwright/test");
const chromium = playwright.chromium ?? playwright.default.chromium;
const axeModule = await load("apps/e2e", "@axe-core/playwright");
const AxeBuilder = axeModule.AxeBuilder ?? axeModule.default?.default ?? axeModule.default;

const dist = (name, entry = "index") => path.join(repo, "packages", name, `dist/${entry}.js`);
const alias = [
  { find: "@surfaces-ui/data/server", replacement: dist("data", "server") },
  { find: "@surfaces-ui/data", replacement: dist("data") },
  { find: "@surfaces-ui/proto", replacement: dist("proto") },
];
// The page, built to static files.
const out = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "s1-own-"));
await build({ root: path.join(here, "own-backend"), logLevel: "warn", configFile: false, resolve: { alias }, build: { outDir: out, emptyOutDir: true, target: "esnext" } });
// The recipe's server code, loaded as it is written (TypeScript), and nothing else on the server.
const loader = await createServer({ root: path.join(repo, "apps/recipes"), configFile: false, logLevel: "warn", server: { middlewareMode: true }, appType: "custom", resolve: { alias } });
const recipe = path.join(repo, "apps/recipes/src/own-operations");
const { ticketHandler } = await loader.ssrLoadModule(path.join(recipe, "operations.ts"));
const { operationsRoute } = await loader.ssrLoadModule(path.join(recipe, "route.ts"));
const sessions = { "s-ana": { id: "u-ana", name: "Ana" }, "s-ben": { id: "u-ben", name: "Ben" } };
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

/** A fresh backend for each pass, so every pass starts from the same three tickets. */
function serve() {
  // A stand-in for a session cookie: the evidence page says which session it has in a header.
  const POST = operationsRoute(ticketHandler(), (request) => sessions[request.headers.get("x-evidence-session") ?? ""]);
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/operations") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await POST(new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers: req.headers, ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}) }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
      return;
    }
    const file = path.join(out, path.normalize(req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0]));
    if (!file.startsWith(out) || !fs.existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = async (page) => {
  const all = await new AxeBuilder({ page }).withTags(TAGS).disableRules(["target-size"]).analyze();
  const size = await new AxeBuilder({ page }).withRules(["target-size"]).analyze();
  return [...all.violations, ...size.violations].flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};

const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const buttons = ["low", "high", "approve", "other", "log"];
const adds = { low: 3, high: 1, approve: 2, other: 3, log: 1 };
const report = [];
const browser = await chromium.launch(process.env.SURFACES_CHROMIUM ? { executablePath: process.env.SURFACES_CHROMIUM } : {});
try {
  for (const [size, viewport] of Object.entries(sizes)) {
    for (const scheme of ["light", "dark"]) {
      const server = await serve();
      const context = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      const hosts = new Set();
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("request", (r) => hosts.add(new URL(r.url()).host));
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForSelector("body[data-ready=true]");
      const violations = { loaded: await axe(page) };
      let replies = 0;
      const focus = [];
      for (const id of buttons) {
        await page.keyboard.press("Tab");
        focus.push(await page.evaluate(() => document.activeElement?.id));
        await page.keyboard.press("Enter");
        replies += adds[id];
        await page.waitForFunction((n) => document.querySelectorAll("#replies li").length >= n, replies);
        if (id === "high") violations.needsApproval = await axe(page);
      }
      violations.done = await axe(page);
      await page.screenshot({ path: path.join(here, `5-own-backend-${size}-${scheme}.png`), fullPage: true });
      report.push({
        size,
        scheme,
        focusOrder: focus,
        axe: Object.fromEntries(Object.entries(violations).map(([k, v]) => [k, v.length])),
        axeDetail: Object.values(violations).flat(),
        consoleErrors: errors,
        // Every request the page made went to this one plain server.
        hosts: [...hosts],
        pageScrollsSideways: await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth),
        replies: await page.locator("#replies li").allTextContents(),
        runLog: await page.locator("#runs li").allTextContents(),
      });
      await context.close();
      await new Promise((resolve) => server.close(resolve));
    }
  }
} finally {
  await browser.close();
  await loader.close();
  fs.rmSync(out, { recursive: true, force: true });
}
fs.writeFileSync(path.join(here, "report-own-backend.json"), `${JSON.stringify(report, null, 2)}\n`);
for (const r of report) console.log(`${r.size} ${r.scheme}: axe ${JSON.stringify(r.axe)}, console errors ${r.consoleErrors.length}, focus ${r.focusOrder.join(" > ")}, hosts ${r.hosts.length}, sideways scroll ${r.pageScrollsSideways}`);
if (report.some((r) => r.axeDetail.length > 0 || r.consoleErrors.length > 0 || r.pageScrollsSideways || r.hosts.length !== 1 || r.focusOrder.join() !== buttons.join())) process.exitCode = 1;
