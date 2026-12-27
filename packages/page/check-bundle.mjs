// Run after `vite build`: fails when the bundle carries what it should borrow
// or leave out (a second ECharts, CodeMirror) or grows past its budget.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const file = path.join(import.meta.dirname, "dist", "surfaces-page.js");
const code = fs.readFileSync(file, "utf8");
const problems = [];
if (/zrender|ZRender/.test(code)) problems.push("ECharts is inside; the page's own window.echarts should be used (src/echarts-global.ts).");
if (/cm-editor|cm-content/.test(code)) problems.push("CodeMirror is inside; the SQL editor should be the plain one (src/plain-editor.tsx).");
// Components that read from a backend of their own are stand-ins here (src/left-out.tsx); the page draws a notice for them.
const LEFT_OUT = /sf-alert-editor|Reading the lineage/;
if (LEFT_OUT.test(code)) problems.push("The alert components or ColumnLineageView are inside; they should be the stand-ins (src/left-out.tsx).");
const gzipped = zlib.gzipSync(code).length;
// 400 KB until the record form (RecordForm, a page's `record`, the leave prompt) added 9 KB; the script was at 399 KB before it.
// 410 KB until the grid's pins, rules and viewer, the chart's reference lines, the calendar and the five components that joined
// the catalog (SmallMultiples, GeoMap, DateRangePicker, ExportButton, TreeTable) added 17 KB, and the cohort grid, the metric tree and the chart's expected range 6 KB more; the script is at 432 KB with them.
// 440 KB until the quality scorecard added 3 KB and the alert list and editor (with alerts.proto) 7 KB; the script is at 442 KB with them.
// Column lineage then took it to 448 KB. Leaving out the alert list and editor and ColumnLineageView, which a plain page cannot give a backend, took 6 KB off: 441 KB.
// 460 KB once main's date and time controls and highlighted code, and AskCard and AskPointer, took it to 451 KB.
// 470 KB once the deck (main) and the elements with the chart colours for an accent (5 KB) met at 460 KB. CI's zlib
// writes the same script 1 to 3 KB larger than a Mac's, so leave more than that under the budget.
// 480 KB once the failed-query state with its try again, the plain refusal messages and a table that shows its last rows
// took it to 468 KB on a Mac and 471 KB in CI.
const BUDGET = 480 * 1024;
if (gzipped > BUDGET) problems.push(`It is ${Math.round(gzipped / 1024)} KB gzipped, over the ${BUDGET / 1024} KB budget.`);
if (problems.length > 0) {
  console.error(`surfaces-page.js:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`surfaces-page.js: ${Math.round(gzipped / 1024)} KB gzipped, no ECharts or CodeMirror inside.`);

// The connected script: the same page with a data source over a host's connectors.
const connectedFile = path.join(import.meta.dirname, "dist", "surfaces-connected.js");
const connected = fs.readFileSync(connectedFile, "utf8");
const connectedProblems = [];
if (/zrender|ZRender/.test(connected)) connectedProblems.push("ECharts is inside.");
if (/cm-editor|cm-content/.test(connected)) connectedProblems.push("CodeMirror is inside.");
if (LEFT_OUT.test(connected)) connectedProblems.push("The alert components or ColumnLineageView are inside.");
if (/polyglot_sql|WebAssembly\.instantiate/.test(connected)) connectedProblems.push("The SQL parser is inside; it should be the stand-in (src/no-parser.ts).");
if (/StreamableHTTP|jsonrpc/.test(connected)) connectedProblems.push("An MCP client is inside; the host holds the connection (import @surfaces-ui/engine-mcp/hosted).");
if (!connected.includes("mountConnectedPage")) connectedProblems.push("mountConnectedPage is missing.");
const connectedGzipped = zlib.gzipSync(connected).length;
// 460 KB until the same additions; the connected script is at 469 KB with them.
// 480 KB until the scorecard and the alerts; the connected script is at 479 KB with them.
// 490 KB until the same additions; the connected script is at 488 KB with them.
// 510 KB once the looks, the furniture (Masthead, SectionHead) and the HTML highlighter met at 500 KB.
// 520 KB once charts that give their numbers (amounts on bars, a heat map's cells, a funnel as bars, a flow's node order)
// added 5 KB to each script: 510 KB on a Mac.
const CONNECTED_BUDGET = 520 * 1024;
if (connectedGzipped > CONNECTED_BUDGET) connectedProblems.push(`It is ${Math.round(connectedGzipped / 1024)} KB gzipped, over the ${CONNECTED_BUDGET / 1024} KB budget.`);
if (connectedProblems.length > 0) {
  console.error(`surfaces-connected.js:\n${connectedProblems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
// Each other script's stylesheet is the page's own, byte for byte: one file to ship.
for (const name of ["surfaces-connected.css", "surfaces-document.css"]) {
  const duplicate = path.join(import.meta.dirname, "dist", name);
  if (!fs.existsSync(duplicate)) continue;
  if (!fs.readFileSync(duplicate).equals(fs.readFileSync(path.join(import.meta.dirname, "dist", "surfaces-page.css")))) {
    console.error(`${name} differs from surfaces-page.css; the scripts must share one stylesheet.`);
    process.exit(1);
  }
  fs.unlinkSync(duplicate);
}
console.log(`surfaces-connected.js: ${Math.round(connectedGzipped / 1024)} KB gzipped, no SQL parser or MCP client inside.`);

// The document script: the page script with the deck and report editors and their files (PowerPoint, Word, HTML, Markdown).
const documentCode = fs.readFileSync(path.join(import.meta.dirname, "dist", "surfaces-document.js"), "utf8");
const documentProblems = [];
if (/zrender|ZRender/.test(documentCode)) documentProblems.push("ECharts is inside.");
if (/cm-editor|cm-content/.test(documentCode)) documentProblems.push("CodeMirror is inside.");
if (!documentCode.includes("mountDocument")) documentProblems.push("mountDocument is missing.");
const documentGzipped = zlib.gzipSync(documentCode).length;
// 544 KB with the select filter (FilterSelect), about 2 KB in each script; CI's zlib writes about 1 KB more than a Mac's.
// 556 KB with the charts that give their numbers, 5 KB in each script: 546 KB on a Mac.
// 566 KB with a deck's stats and figure layouts, its lists and its layout notes: 557 KB on a Mac.
const DOCUMENT_BUDGET = 566 * 1024;
if (documentGzipped > DOCUMENT_BUDGET) documentProblems.push(`It is ${Math.round(documentGzipped / 1024)} KB gzipped, over the ${DOCUMENT_BUDGET / 1024} KB budget.`);
if (documentProblems.length > 0) {
  console.error(`surfaces-document.js:\n${documentProblems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`surfaces-document.js: ${Math.round(documentGzipped / 1024)} KB gzipped, no ECharts or CodeMirror inside.`);
