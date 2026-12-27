import { chromium } from "@playwright/test";
const dir = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1288, height: 900 }, deviceScaleFactor: 1.5 });
const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 300))); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 300)));
await p.addInitScript(() => {});
await p.goto(`file://${dir}/index.html`); await p.waitForTimeout(3000);
await p.evaluate(() => { const c = document.querySelectorAll(".sf-chart"); c[5].parentElement.style.setProperty("--sf-chart-font-size", "15px"); document.querySelectorAll("details.sf-chart-table").forEach((d) => (d.open = true)); });
// the font size is read when the chart is drawn: reload that one by resizing is not enough, so set it before mount on a second pass
console.log("alerts", await p.locator("[role=alert]").allTextContents(), errs, await p.locator(".sf-chart-note").allTextContents());
await p.screenshot({ path: `${dir}/g2.png`, fullPage: true });
await b.close();
