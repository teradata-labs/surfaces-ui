// Screenshots of both sides of each page, to check they drew. Writes results/shots/.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { serve } from "./serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const chartJs = readFileSync(new URL("./node_modules/chart.js/dist/chart.umd.min.js", import.meta.url));
const dir = new URL("../results/shots/", import.meta.url); mkdirSync(dir, { recursive: true });
const server = await serve(); const browser = await chromium.launch();
for (const kind of ["dashboard", "report", "form", "landing", "chat", "website", "operations"]) {
  const site = kind === "landing" || kind === "website";
  for (const [side, url] of [["surfaces", site ? `/page.html?doc=${kind}` : `/page-script.html?doc=${kind}`], ["html", kind === "website" ? "/out/pages/site/index.html" : `/out/pages/${kind}.html`]]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await page.route("https://cdn.jsdelivr.net/npm/chart.js@4", (r) => r.fulfill({ body: chartJs, contentType: "text/javascript" }));
    await page.goto(`http://127.0.0.1:5299${url}`); await page.waitForTimeout(2500);
    await page.screenshot({ path: new URL(`${kind}-${side}.png`, dir).pathname, fullPage: true });
    await page.close();
  }
}
await browser.close(); server.close();
