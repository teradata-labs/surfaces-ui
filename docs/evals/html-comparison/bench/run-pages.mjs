// The page benchmark: for each kind of page, the tokens a model writes for it as a Surfaces document and as static
// HTML, the tokens of one change to it, and how long each takes to draw in headless Chromium.
// Usage: node run-pages.mjs [runs]. Writes results/pages.json and the pages themselves to out/pages/.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { serve } from "./serve.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { countTokens } = require("@anthropic-ai/tokenizer");
const { getEncoding } = require("js-tiktoken");
const o200k = getEncoding("o200k_base");
const spec = await import("../../../../packages/spec/dist/index.js");
const S = await import("../pages/surfaces.mjs");
const H = await import("../pages/html.mjs");
const { orders } = await import("../pages/data.mjs");
const runs = Number(process.argv[2] ?? 5);
const out = new URL("./out/pages/", import.meta.url);
mkdirSync(new URL("site/", out), { recursive: true });

const tokens = (text) => ({ chars: text.length, claude: countTokens(text), o200k: o200k.encode(text).length });
const json = (x) => JSON.stringify(x);
const catalogOf = (p) => (p.catalogId.includes("site") ? spec.siteCatalog : spec.analyticsCatalog);
const used = (p) => [...new Set(p.components.map((c) => c.component))];
// A str_replace call as a model sends it: the tool input, as JSON.
const patch = (e) => json({ command: e.old === null ? "create" : "str_replace", path: e.file, ...(e.old === null ? { file_text: e.new } : { old_str: e.old, new_str: e.new }) });
const apply = (files, edits) => { const next = { ...files }; for (const e of edits) { if (e.old === null) next[e.file] = e.new; else { if (next[e.file].split(e.old).length !== 2) throw new Error(`${e.file}: "${e.old.slice(0, 40)}" is not there once`); next[e.file] = next[e.file].replace(e.old, () => e.new); } } return next; };

const KINDS = ["dashboard", "report", "form", "landing", "chat", "website", "operations"];
const rows = [];
for (const kind of KINDS) {
  // What the model writes for the page.
  const doc = kind === "website" ? S.website : S[kind];
  const surfacesText = kind === "chat" ? S.chatText + "\n" + json(S.chatMessage(S.chat)) : json(doc);
  const htmlFiles = kind === "website" ? H.website : { [`${kind}.html`]: H[kind] };
  const htmlText = (kind === "chat" ? S.chatText + "\n" : "") + Object.values(htmlFiles).join("\n");
  // Checks: the document passes the catalog, and the edits apply.
  const problems = kind === "website" ? spec.validateApp(S.website, spec.siteCatalog) : spec.validatePage(doc, catalogOf(doc));
  if (problems.length) throw new Error(`${kind}: ${json(problems)}`);
  if (!["chat", "website"].includes(kind)) { const r = spec.editPage(doc, S.edits[kind].send, catalogOf(doc)); if (r.problems?.length) throw new Error(`${kind} edit: ${json(r.problems)}`); }
  const changed = apply(htmlFiles, H.edits[kind]);
  const rewritten = Object.entries(changed).filter(([f, t]) => htmlFiles[f] !== t).map(([, t]) => t).join("\n");
  // The instructions a model needs before it can write the Surfaces document: every component it uses written out.
  const pages = kind === "website" ? S.website.pages.map((p) => p.page) : [doc];
  const names = [...new Set(pages.flatMap(used))];
  const prompt = spec.surfaceAgentPrompt(catalogOf(pages[0]), { components: names });
  const fullPrompt = spec.surfaceAgentPrompt(catalogOf(pages[0]));
  rows.push({
    kind, components: pages.reduce((n, p) => n + p.components.length, 0), types: names.length,
    surfaces: tokens(surfacesText), html: tokens(htmlText),
    edit: { ask: S.edits[kind].ask, surfaces: tokens(json(S.edits[kind].send)), htmlPatch: tokens(H.edits[kind].map(patch).join("\n")), htmlRewrite: tokens(rewritten) },
    instructions: { written: names, focused: tokens(prompt), whole: tokens(fullPrompt) },
  });
  // The files the browser opens: the document with its rows, and the HTML as written.
  if (kind === "website") writeFileSync(new URL("website.json", out), json({ ...S.website, data: { tables: { orders } } }));
  else for (const [i, p] of pages.entries()) writeFileSync(new URL(`${kind}${i ? "-" + i : ""}.json`, out), json({ ...p, data: { tables: { orders } } }));
  for (const [f, t] of Object.entries(htmlFiles)) writeFileSync(new URL(kind === "website" ? `site/${f}` : f, out), kind === "chat" ? `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Reply</title></head><body>${t}</body></html>` : t);
}

// Drawing: time to first paint, and to the last change to the page (the page settled), median of the runs.
const server = await serve();
const browser = await chromium.launch();
const chartJs = readFileSync(new URL("./node_modules/chart.js/dist/chart.umd.min.js", import.meta.url));
const settle = () => new Promise((resolve) => {
  let last = performance.now();
  new MutationObserver(() => (last = performance.now())).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const check = () => (performance.now() - last > 1000 ? resolve({ settled: last, fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime, nodes: document.getElementsByTagName("*").length, bytes: performance.getEntriesByType("resource").reduce((n, r) => n + r.encodedBodySize, 0) + performance.getEntriesByType("navigation")[0].encodedBodySize }) : setTimeout(check, 100));
  check();
});
async function draw(url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://cdn.jsdelivr.net/npm/chart.js@4", (r) => r.fulfill({ body: chartJs, contentType: "text/javascript" }));
  await page.goto(url, { waitUntil: "commit" });
  const r = await page.evaluate(settle);
  await context.close();
  return { ...r, errors };
}
const median = (xs) => +xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)].toFixed(0);
for (const row of rows) {
  const surfacesUrl = row.kind === "landing" || row.kind === "website" ? `/page.html?doc=${row.kind}` : `/page-script.html?doc=${row.kind}`;
  const htmlUrl = row.kind === "website" ? "/out/pages/site/index.html" : `/out/pages/${row.kind}.html`;
  for (const [side, url] of [["surfaces", surfacesUrl], ["html", htmlUrl]]) {
    const all = [];
    for (let i = 0; i < runs; i++) all.push(await draw(`http://127.0.0.1:5299${url}`));
    row[side].draw = { firstPaintMs: median(all.map((x) => x.fcp ?? NaN)), settledMs: median(all.map((x) => x.settled)), domNodes: median(all.map((x) => x.nodes)), transferKB: +(all[0].bytes / 1024).toFixed(0), errors: [...new Set(all.flatMap((x) => x.errors))], script: row.kind === "landing" || row.kind === "website" ? "bench bundle (every renderer)" : side === "surfaces" ? "surfaces-page.js + echarts" : undefined };
  }
  console.log(row.kind, "tokens", row.surfaces.claude, "vs", row.html.claude, "| edit", row.edit.surfaces.claude, row.edit.htmlPatch.claude, row.edit.htmlRewrite.claude, "| settled", row.surfaces.draw.settledMs, "vs", row.html.draw.settledMs, row.surfaces.draw.errors, row.html.draw.errors);
}
await browser.close();
server.close();
mkdirSync(new URL("../results/", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/pages.json", import.meta.url), JSON.stringify({ when: new Date().toISOString(), runs, tokenizers: { claude: "@anthropic-ai/tokenizer (the published Claude tokenizer; newer models count differently)", o200k: "js-tiktoken o200k_base, as a second opinion" }, rows }, null, 2));
