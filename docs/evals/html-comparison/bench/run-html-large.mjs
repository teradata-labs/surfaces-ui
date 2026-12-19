// The plain HTML table past 50,000 rows, alone: 250,000 rows, then 1,000,000. Run after `node make-tables.mjs 250000,1000000`.
// Prints the load time and DOM size, or when the tab crashed. Results by hand in results/tables-html-large.json.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const { serve } = await import("./serve.mjs");
const s = await serve(); const b = await chromium.launch();
for (const n of [250000, 1000000]) {
  const p = await b.newPage(); const t = Date.now(); let crashed = false;
  p.on("crash", () => { crashed = true; console.log(n, "crash after", Date.now() - t, "ms"); });
  try { await p.goto(`http://127.0.0.1:5299/out/table-${n}.html`, { waitUntil: "load", timeout: 300000 }); console.log(n, "load", await p.evaluate(() => performance.getEntriesByType("navigation")[0].loadEventEnd), "nodes", await p.evaluate(() => document.getElementsByTagName("*").length)); } catch (e) { console.log(n, "error", String(e).split("\n")[0], Date.now() - t); }
  await p.close().catch(() => {});
}
await b.close(); s.close();
