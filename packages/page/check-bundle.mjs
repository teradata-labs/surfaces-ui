// Run after `vite build`: fails when the bundle carries what it should borrow
// or leave out (a second ECharts, CodeMirror) or grows past its budget.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { JSDOM } from "jsdom";
import { A2UI_VERSION, DECK_PACKAGE_FORMAT, DECK_PACKAGE_VERSION, REPORT_PACKAGE_FORMAT, REPORT_PACKAGE_VERSION, analyticsCatalog, parseApp, validateApp } from "@surfaces-ui/spec";

const file = path.join(import.meta.dirname, "dist", "surfaces-page.js");
const code = fs.readFileSync(file, "utf8");
const problems = [];
if (/zrender|ZRender/.test(code)) problems.push("ECharts is inside; the page's own window.echarts should be used (src/echarts-global.ts).");
if (/cm-editor|cm-content/.test(code)) problems.push("CodeMirror is inside; the SQL editor should be the plain one (src/plain-editor.tsx).");
// Components that read from a backend of their own are stand-ins here (src/left-out.tsx); the page draws a notice for them.
const LEFT_OUT = /sf-alert-editor|Reading the lineage/;
if (LEFT_OUT.test(code)) problems.push("The alert components or ColumnLineageView are inside; they should be the stand-ins (src/left-out.tsx).");
// What the scripts leave out of the libraries they carry, and what would break if a reader of it got in.
// zod's JSON Schema writers are stand-ins in the page and connected scripts (src/no-json-schema.ts): catalogJson, and
// the catalog's prompt, would throw. The first mark is catalogJson's own; the second is the option every caller of
// z.toJSONSchema in the library passes, so a prompt or a component's docs is seen too. The document script writes
// JSON Schema (its chat's prompt) and carries the writers; that it works is run below, not read from its text.
const WRITES_JSON_SCHEMA = /#\/\$defs\/anyComponent|unrepresentable:/;
const NO_JSON_SCHEMA = "Something that writes JSON Schema is inside (catalogJson, catalogEditorSchema, a catalog prompt or z.toJSONSchema), and zod's JSON Schema writers are stand-ins here (src/no-json-schema.ts): it would throw. Take the caller out of the script, or build the script from `shared` as the document script is.";
// The catalog's descriptions are out of the page and connected scripts (src/no-descriptions.ts): a prompt or an
// editor's list of components would be drawn with nothing to say. The document script has both and keeps the text.
const A_DESCRIPTION = "Unique within the surface";
const READS_DESCRIPTIONS = /Shared props|there is no data here to draw/;
const describedProblems = (script) => [
  ...(WRITES_JSON_SCHEMA.test(script) ? [NO_JSON_SCHEMA] : []),
  ...(script.includes(A_DESCRIPTION) ? ["The catalog's descriptions are inside; the build should leave them out (src/no-descriptions.ts)."] : []),
  ...(READS_DESCRIPTIONS.test(script) ? ["An agent prompt or the editors' list of components is inside, and this script carries no descriptions for them to read (src/no-descriptions.ts). Build it from `shared` as the document script is."] : []),
];
problems.push(...describedProblems(code));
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
// Leaving out zod's JSON Schema writers (5.5 KB in each script) and, in the page and connected scripts, the catalog's
// descriptions (24 KB) took them to 449, 486 and 557 KB on a Mac. The budgets were left where they were.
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
connectedProblems.push(...describedProblems(connected));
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
if (documentCode.includes("This script does not write JSON Schema")) documentProblems.push("zod's JSON Schema writers are stand-ins (src/no-json-schema.ts); the chat's prompt writes each component's props with them, so a deck would not draw. Build it from `shared` in vite.config.ts.");
if (!documentCode.includes(A_DESCRIPTION)) documentProblems.push("The catalog's descriptions are missing; its editors and its chat read them (build it from `shared` in vite.config.ts).");
const documentGzipped = zlib.gzipSync(documentCode).length;
// 544 KB with the select filter (FilterSelect), about 2 KB in each script; CI's zlib writes about 1 KB more than a Mac's.
// 556 KB with the charts that give their numbers, 5 KB in each script: 546 KB on a Mac.
// 566 KB with a deck's stats and figure layouts, its lists and its layout notes: 557 KB on a Mac.
// 576 KB with zod's JSON Schema writers back (5.5 KB): they were left out of all three scripts, and a deck opened with a
// host's model then drew nothing, because the chat's prompt writes each component's props with them. 567 KB on a Mac,
// after the presenter view and the PowerPoint file's facts and links had taken it to 561 KB.
const DOCUMENT_BUDGET = 576 * 1024;
if (documentGzipped > DOCUMENT_BUDGET) documentProblems.push(`It is ${Math.round(documentGzipped / 1024)} KB gzipped, over the ${DOCUMENT_BUDGET / 1024} KB budget.`);
if (documentProblems.length > 0) {
  console.error(`surfaces-document.js:\n${documentProblems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`surfaces-document.js: ${Math.round(documentGzipped / 1024)} KB gzipped, no ECharts or CodeMirror inside.`);

// A script that leaves text out must still check a document as the library does: each one refuses an app with the
// library's own words, problem for problem.
const catalogId = analyticsCatalog.id;
const wrong = {
  id: "checked",
  title: "Checked",
  catalogId,
  pages: [
    {
      route: "/",
      page: {
        id: "home",
        title: "Home",
        catalogId,
        root: "root",
        components: [
          { id: "root", component: "Column", children: ["a", "b", "c", "d", "e"] },
          { id: "a", component: "Text", text: "A key it does not take", varient: "h1" },
          { id: "b", component: "Text", text: "A value it does not take", variant: "huge" },
          { id: "c", component: "Chart", height: 20 },
          { id: "d", component: "Metric" },
          { id: "e", component: "DataGrid", sourceId: "page", sql: "SELECT 1", filters: [{ column: "a", op: "near" }] },
        ],
      },
    },
  ],
  nav: [{ label: "Gone", to: "/gone" }],
};
const parsedWrong = parseApp(wrong);
const expected = ("problems" in parsedWrong ? parsedWrong.problems : validateApp(parsedWrong.app, analyticsCatalog, {})).map((p) => `${p.path}: ${p.message}`).join("\n");
if (expected.split("\n").length < 10) {
  console.error("The app check-bundle.mjs hands each script no longer has the problems it was written with.");
  process.exit(1);
}
for (const [name, script] of [["surfaces-page.js", code], ["surfaces-connected.js", connected], ["surfaces-document.js", documentCode]]) {
  const dom = new JSDOM('<div id="app"></div>', { runScripts: "outside-only" });
  dom.window.eval(script);
  let said = "";
  try {
    dom.window.surfaces.mountApp(dom.window.document.getElementById("app"), wrong);
  } catch (error) {
    said = String(error?.message);
  }
  dom.window.close();
  if (said !== `The app has problems:\n${expected}`) {
    console.error(`${name}: it does not refuse an app as @surfaces-ui/spec does.\nExpected:\n${expected}\nSaid:\n${said}`);
    process.exit(1);
  }
}
console.log(`All three refuse an app with the library's ${expected.split("\n").length} problems, word for word.`);

// A script must also draw what it is for with everything its host can give, which no test of the source shows: the
// stand-ins above are only in the built script. The document script once drew nothing for a deck whose host had a
// model, because the chat's prompt called a module the build had replaced. So each kind of document is mounted here,
// with no host and with a host that gives a model, and nothing may throw or be left undrawn.
const documentFiles = {
  deck: {
    format: DECK_PACKAGE_FORMAT,
    version: DECK_PACKAGE_VERSION,
    deck: { id: "checked", title: "Checked", catalogId, a2ui: A2UI_VERSION, slides: [{ id: "one", layout: "title", title: "One" }] },
  },
  report: {
    format: REPORT_PACKAGE_FORMAT,
    version: REPORT_PACKAGE_VERSION,
    report: { id: "checked", title: "Checked", catalogId, a2ui: A2UI_VERSION, blocks: [], components: [] },
  },
};
const asked = [];
const modelHost = {
  use: async (name) =>
    name === "sample"
      ? async (messages) => {
          asked.push(String(messages[0]?.content));
          return { text: "[]" };
        }
      : null,
};
const settled = () => new Promise((done) => setTimeout(done, 250));
for (const [kind, documentFile] of Object.entries(documentFiles)) {
  for (const host of [undefined, modelHost]) {
    const where = `surfaces-document.js, a ${kind} ${host ? "with a host that has a model" : "with no host"}`;
    const errors = [];
    const dom = new JSDOM('<div id="app"></div>', { runScripts: "outside-only", pretendToBeVisual: true });
    dom.window.addEventListener("error", (event) => errors.push(String(event.error?.message ?? event.message)));
    dom.window.console.error = (...said) => errors.push(said.map(String).join(" "));
    dom.window.eval(documentCode);
    const element = dom.window.document.getElementById("app");
    try {
      dom.window.surfaces.mountDocument(element, documentFile, host ? { host } : {});
      await settled();
      if (errors.length === 0 && !element.querySelector(".sf-document")?.textContent) errors.push("Nothing was drawn.");
      // The deck's chat is where a prompt is written; asking it shows the prompt reached the model whole.
      if (errors.length === 0 && kind === "deck" && host) {
        const box = element.querySelector(".sf-deck-chat textarea, .sf-deck-chat input");
        const form = box?.closest("form");
        if (!box || !form) errors.push("The deck editor has no chat to ask.");
        else {
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value").set.call(box, "Make the title shorter");
          box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
          await settled();
          form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
          await settled();
          const prompt = asked.at(-1) ?? "";
          // "(optional): " is in a component's prop line, which is written from the prop's JSON Schema.
          for (const part of ["# Writing a deck", "# Editing a deck", "` (optional): "]) {
            if (!prompt.includes(part)) errors.push(`The chat's prompt to the model has no "${part}".`);
          }
        }
      }
    } catch (error) {
      errors.push(String(error?.message ?? error));
    }
    dom.window.close();
    if (errors.length > 0) {
      console.error(`${where}:\n${errors.map((each) => `  - ${each.split("\n")[0]}`).join("\n")}`);
      process.exit(1);
    }
  }
}
console.log("surfaces-document.js draws a deck and a report, with and without a host's model, and its chat's prompt reaches the model.");
