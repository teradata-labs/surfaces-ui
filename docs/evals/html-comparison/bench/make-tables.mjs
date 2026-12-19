// Writes the plain HTML side of the table benchmark: one static file per size, every row in the markup,
// the way a model writes a table into a page. Same six columns and values as grid-entry.tsx.
import { createWriteStream, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const REGIONS = ["North", "South", "East", "West", "Central", "Coastal", "Mountain", "Lakes"];
const STATUS = ["paid", "shipped", "returned", "open"];
const amount = (i) => Math.round(((i * 7919) % 100000) / 7) / 100;
const day = (i) => `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`;
const out = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(out, { recursive: true });
for (const n of (process.argv[2] ?? "10000,50000,1000000").split(",").map(Number)) {
  const file = createWriteStream(`${out}table-${n}.html`);
  file.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Orders</title><style>
body{font:14px system-ui;margin:16px}table{border-collapse:collapse}th,td{padding:4px 8px;border-bottom:1px solid #ddd;text-align:left}td.n{text-align:right}
</style></head><body><h1>Orders</h1><table><thead><tr><th>id</th><th>region</th><th>customer</th><th>amount</th><th>ordered_at</th><th>status</th></tr></thead><tbody>\n`);
  let chunk = "";
  for (let i = 0; i < n; i++) {
    chunk += `<tr><td>${i + 1}</td><td>${REGIONS[i % 8]}</td><td>Customer ${(i * 31) % 9973}</td><td class="n">${amount(i).toFixed(2)}</td><td>${day(i)}</td><td>${STATUS[i % 4]}</td></tr>\n`;
    if (chunk.length > 1 << 20) { file.write(chunk); chunk = ""; }
  }
  file.end(chunk + "</tbody></table></body></html>\n");
  await new Promise((r) => file.on("finish", r));
}
