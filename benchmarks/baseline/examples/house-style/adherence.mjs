// Scores a Surfaces reply against the seven rules of the example house style. No judge: each rule is read from the reply.
import { readFileSync, readdirSync } from "node:fs";

const DATA = new Set(["Chart", "DataGrid", "Table", "PivotTable"]);
const FIGURE = new Set(["Metric", "Stat"]);

function parse(file) {
  const text = readFileSync(file, "utf8");
  const body = (text.match(/```json\s*([\s\S]*?)```/) ?? [null, text])[1];
  const messages = [];
  let depth = 0, start = -1, inString = false, escaped = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inString) { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === "{") { if (depth === 0) start = i; depth++; }
    else if (c === "}") { depth--; if (depth === 0 && start >= 0) { try { messages.push(JSON.parse(body.slice(start, i + 1))); } catch {} start = -1; } }
  }
  const components = new Map(); let metadata;
  for (const m of messages) {
    if (m.createSurface) { metadata = m.createSurface.metadata; for (const c of m.createSurface.components ?? []) components.set(c.id, c); }
    if (m.updateComponents) for (const c of m.updateComponents.components ?? []) components.set(c.id, c);
  }
  return { components, metadata };
}

const kids = (c) => [...(Array.isArray(c.children) ? c.children : []), ...(typeof c.child === "string" ? [c.child] : [])];
const str = (v) => (typeof v === "string" ? v : "");

export function score(file) {
  const { components, metadata } = parse(file);
  const all = [...components.values()];
  const get = (id) => components.get(id);
  const root = get("root");
  const first = root && (root.component === "Masthead" ? root : get(kids(root)[0]));
  const heads = all.filter((c) => c.component === "SectionHead");
  const headings = [...all.filter((c) => c.component === "Masthead" || c.component === "SectionHead").map((c) => str(c.title)), ...all.filter((c) => c.component === "Text" && /^h[1-4]$/.test(c.variant ?? "")).map((c) => str(c.text))].filter(Boolean);
  const charts = all.filter((c) => c.component === "Chart");
  const readAloud = charts.filter((chart) => {
    const parent = all.find((c) => kids(c).includes(chart.id));
    const next = parent && get(kids(parent)[kids(parent).indexOf(chart.id) + 1]);
    return next?.component === "Text" && next.variant === "caption" && /\d/.test(str(next.text));
  });
  const rules = {
    "1 look": (metadata?.extensions?.surfaces_theme ?? metadata?.surfaces_theme)?.preset === "Broadsheet",
    "2 opens with the finding": first?.component === "Masthead" && first.layout === "broadsheet" && /\d/.test(str(first.standfirst)),
    "3 parts have heads": heads.length > 0 && heads.every((h) => h.layout === "broadsheet") && headings.every((h) => !/\.$/.test(h.trim()) && !(h.length > 3 && h === h.toUpperCase() && /[A-Z]/.test(h))),
    "4 a chart is read aloud": charts.length === 0 ? null : readAloud.length === charts.length,
    "5 four figures at most": all.filter((c) => c.component === "Grid" || c.component === "Row").every((c) => kids(c).filter((id) => FIGURE.has(get(id)?.component)).length <= 4),
    "6 no boxes around data": all.filter((c) => c.component === "Card").every((c) => !kids(c).some((id) => DATA.has(get(id)?.component))),
    "7 one call to action": all.filter((c) => c.component === "Button" && c.variant === "primary").length <= 1,
  };
  return { rules, components: all.length };
}

const dir = process.argv[2];
// --final scores the page that was drawn: the retried reply where there is one, else the first.
const final = process.argv.includes("--final");
const names = readdirSync(dir);
const files = names.filter((f) => /^surfaces-.*-build-r\d\.reply\.md$/.test(f)).sort().map((f) => { const again = f.replace(".reply.md", "~retry.reply.md"); return final && names.includes(again) ? again : f; });
const totals = {};
for (const f of files) {
  const { rules, components } = score(`${dir}/${f}`);
  const line = Object.entries(rules).map(([k, v]) => `${k.split(" ")[0]}:${v === null ? "-" : v ? "y" : "n"}`).join(" ");
  console.log(f.replace(/surfaces-claude-sonnet-5-5-|-build|\.reply\.md/g, ""), components, line);
  for (const [k, v] of Object.entries(rules)) { totals[k] ??= [0, 0]; if (v !== null) { totals[k][1]++; if (v) totals[k][0]++; } }
}
let met = 0, asked = 0;
for (const [k, [a, b]] of Object.entries(totals)) { console.log(`${k}: ${a} of ${b}`); met += a; asked += b; }
console.log(`all rules: ${met} of ${asked}`);
