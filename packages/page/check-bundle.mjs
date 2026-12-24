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
// 470 KB once the grid's cell formats, the filter controls, the stacked-area chart and the site's Figures and bands took it to 464 KB.
// 476 KB once content-aware column widths (measured in the page, a pinned first column, wrapping), the eleven named hues of a `values` map, codes as words and a Metric's change from the range before (whole months by name) took it to 475 KB; it was 468 KB before them.
// 477 KB once a Metric's change on All time (the latest complete month against the one before, found from the data) took it to 476 KB.
// 481 KB once every chart is read to a screen reader (a generated name and a hidden table of its rows, 3 KB), the grid's "more columns" cue and the site's Plans, Steps, Hero aside and kicker took it to 480 KB; it was 476 KB before them.
// 492 KB once values are printed on marks (bars, stacks, funnel stages, heat-map cells, flows), the funnel, heat map and flows are redrawn to be read, marks past a reference line are emphasised, a chart has a caption and a summary and a time axis writes its year starts, and column names read as words took it to 491 KB (chart code is 25 KB minified of it, no new ECharts part); it was 480 KB before them.
// 495 KB once the charts of a page share colours and name themselves, a choice list holds its values, forms are drawn as forms (a waiting field, a measure), a list keeps its key columns in view and a Metric compares another query took it to 494 KB; it was 491 KB before them.
// 496 KB once a page's reader never sees a developer's notice or a database's error, a table is drawn whole when its height would hide a row or two, a calculation may be written with aggregate calls and a reply contract may hold if / then / else took it to 495 KB; it was 494 KB before them.
// 506 KB once a theme can choose its typeface, type scale, tinted ground and corners (fonts, a derived neutral and its checks), pages have a layout and a ground of their own, charts calm their series colours and write their axes, legends and bar widths, tables rank, fit, total and summarise, a filter bar is one button, figures are drawn as bars, a Faq is added and forms mark facts and what is required took it to 505 KB; it was 495 KB before them.
// 507 KB once Metric rows, wrapping filter bars, form gaps, a hero aside, figure sizing, quiet chart failures, status badges, and drawing every bar with its key and bar width read right took it to 506.1 KB; it was 505 KB before them.
// 509 KB once a larger text scale, form, table, read-out and hero-figure defaults, and bars that fill their band with label rules for names, months and stacks took it to 508.1 KB; it was 506.1 KB before them.
// 510 KB once forms mark each required field, a reference line's name sits above the line on a wide chart, small headings in a condensed face take a size and tracking, and bars, heat maps, funnels, flows, landing sections and lists are finished took it to 509.9 KB; it was 508.1 KB before them.
// 511 KB once a reference line's name keeps off a line chart's data took it to 510.1 KB.
// 513 KB once flows are ordered and coloured to be read and a missing category is named instead of drawn as null, tables hide their least useful columns first, headlines carry a measure's one definition and a check reports a figure written two ways, and a dashboard has a default hierarchy took it to 512.3 KB.
const BUDGET = 513 * 1024;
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
// 510 KB until the same additions; the connected script is at 501 KB with them.
// 513 KB once the same additions; the connected script is at 512 KB with them.
// 514 KB once the same: the connected script is at 513 KB with it.
// 518 KB once the same: the connected script is at 517 KB with them.
// 529 KB once the same: the connected script is at 528 KB with them (the page's 11 KB over its last budget, and the connector's own code unchanged).
// 532 KB once the same: the connected script is at 531 KB with them.
// 533 KB with the same readers' changes: the connected script is at 532 KB with them.
// 543 KB with the same additions: the connected script is at 542 KB with them; it was 532 KB before.
// 545 KB with the same additions: the connected script is at 544.8 KB with them; it was 542 KB before.
// 546 KB once a `values` map reads the common words for a tone (`negative`, `good`, `caution`) as the catalog's: the connected script is at 545.1 KB with it.
// 547 KB with the same additions: the connected script is at 546.7 KB with them; it was 545.1 KB before.
// 550 KB with the same additions: the connected script is at 549.2 KB with them; it was 546.7 KB before.
const CONNECTED_BUDGET = 550 * 1024;
if (connectedGzipped > CONNECTED_BUDGET) connectedProblems.push(`It is ${Math.round(connectedGzipped / 1024)} KB gzipped, over the ${CONNECTED_BUDGET / 1024} KB budget.`);
if (connectedProblems.length > 0) {
  console.error(`surfaces-connected.js:\n${connectedProblems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
// Its stylesheet is the page's own, byte for byte: one file to ship, not two.
const duplicate = path.join(import.meta.dirname, "dist", "surfaces-connected.css");
if (fs.existsSync(duplicate)) {
  if (!fs.readFileSync(duplicate).equals(fs.readFileSync(path.join(import.meta.dirname, "dist", "surfaces-page.css")))) {
    console.error("surfaces-connected.css differs from surfaces-page.css; the two scripts must share one stylesheet.");
    process.exit(1);
  }
  fs.unlinkSync(duplicate);
}
console.log(`surfaces-connected.js: ${Math.round(connectedGzipped / 1024)} KB gzipped, no SQL parser or MCP client inside.`);
