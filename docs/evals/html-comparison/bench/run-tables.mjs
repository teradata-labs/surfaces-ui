// The table benchmark: a plain HTML table, DataGrid and TreeTable at each size, in headless Chromium.
// Usage: node run-tables.mjs [sizes] [runs]   e.g. node run-tables.mjs 10000,50000,1000000 3
// Writes results/tables.json. Each run is a fresh browser context; the median of the runs is reported.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, writeFileSync } from "node:fs";
import { serve } from "./serve.mjs";
const sizes = (process.argv[2] ?? "10000,50000,1000000").split(",").map(Number);
const runs = Number(process.argv[3] ?? 3);
const LIMIT = 300_000;
const server = await serve();
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });

async function metrics(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return { domNodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1) };
}

// Jump to the middle of the rows and time until the row there is drawn.
const jump = (n) => `(async () => {
  const want = ${Math.floor(n / 2)};
  const boxes = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 10 && getComputedStyle(e).overflowY !== "visible");
  const box = boxes.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? document.scrollingElement;
  const t = performance.now();
  box.scrollTop = box.scrollHeight / 2;
  box.dispatchEvent(new Event("scroll"));
  const drawn = () => [...document.querySelectorAll("[aria-rowindex]")].some((r) => Math.abs(+r.getAttribute("aria-rowindex") - want) < want * 0.1);
  await new Promise((resolve) => { const tick = () => (performance.now() - t < 10000 && document.querySelector("[aria-rowindex]") && !drawn() ? requestAnimationFrame(tick) : requestAnimationFrame(() => resolve())); tick(); });
  return performance.now() - t;
})()`;

async function once(kind, n) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    if (kind === "html") {
      await page.goto(`http://127.0.0.1:5299/out/table-${n}.html`, { waitUntil: "load", timeout: LIMIT });
      const t = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const fcp = performance.getEntriesByName("first-contentful-paint")[0];
        r({ ready: performance.now(), firstPaint: fcp?.startTime, load: nav.loadEventEnd });
      }))));
      const m = await metrics(page);
      const scroll = await page.evaluate(jump(n));
      return { ready: t.ready, firstPaint: t.firstPaint, ...m, jumpMs: scroll, errors };
    }
    await page.goto(`http://127.0.0.1:5299/grid.html?kind=${kind}&rows=${n}`, { timeout: LIMIT });
    await page.waitForFunction(() => window.bench, null, { timeout: LIMIT, polling: 50 });
    const b = await page.evaluate(() => window.bench);
    const fcp = await page.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime);
    const m = await metrics(page);
    const scroll = await page.evaluate(jump(n));
    return { ready: b.sinceNav, firstPaint: fcp, rowsMadeMs: b.made, mountToRowsMs: b.firstRows, ...m, jumpMs: scroll, errors };
  } catch (e) {
    return { failed: String(e).split("\n")[0] };
  } finally {
    await context.close();
  }
}

const median = (xs) => { const s = xs.filter((x) => typeof x === "number").sort((a, b) => a - b); return s.length ? +s[Math.floor(s.length / 2)].toFixed(1) : null; };
const results = [];
for (const n of sizes) for (const kind of ["html", "grid", "tree"]) {
  const all = [];
  for (let r = 0; r < runs; r++) { const x = await once(kind, n); all.push(x); if (x.failed) break; }
  const keys = [...new Set(all.flatMap(Object.keys))].filter((k) => k !== "errors" && k !== "failed");
  const row = { kind, rows: n, runs: all.length, ...Object.fromEntries(keys.map((k) => [k, median(all.map((x) => x[k]))])) };
  const failed = all.find((x) => x.failed); if (failed) row.failed = failed.failed;
  const errs = all.flatMap((x) => x.errors ?? []); if (errs.length) row.errors = [...new Set(errs)];
  console.log(JSON.stringify(row));
  results.push(row);
}
mkdirSync(new URL("../results/", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/tables.json", import.meta.url), JSON.stringify({ when: new Date().toISOString(), chromium: browser.version(), sizes, runs, results }, null, 2));
await browser.close();
server.close();
