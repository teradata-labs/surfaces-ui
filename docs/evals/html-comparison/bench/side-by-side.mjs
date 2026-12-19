// Puts each page's two screenshots side by side, the Surfaces document on the left. Reads results/shots/, writes
// results/side-by-side/. Run after shots.mjs.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = new URL("../results/shots/", import.meta.url);
const dir = new URL("../results/side-by-side/", import.meta.url); mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
for (const kind of ["dashboard", "report", "form", "landing", "chat", "website", "operations"]) {
  const img = (side) => `data:image/png;base64,${readFileSync(new URL(`${kind}-${side}.png`, shots)).toString("base64")}`;
  const page = await browser.newPage({ viewport: { width: 2584, height: 900 } });
  await page.setContent(`<body style="margin:0;display:flex;gap:24px;background:#d6d3ce;font:bold 22px system-ui">
    ${[["surfaces", "Surfaces document"], ["html", "Static HTML"]].map(([s, t]) => `<div style="flex:1;background:#fff;overflow:hidden;max-height:945px"><div style="padding:8px">${kind}: ${t}</div><img src="${img(s)}" style="width:100%;display:block"></div>`).join("")}</body>`);
  await page.waitForTimeout(200);
  await page.screenshot({ path: new URL(`${kind}.png`, dir).pathname, clip: { x: 0, y: 0, width: 2584, height: 945 } });
  await page.close();
}
await browser.close();
