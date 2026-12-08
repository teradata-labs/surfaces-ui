// Writes what an agent is told about app documents, from the Surfaces UI catalog this window draws with, so the
// prompt and the component documentation the Go process hands out can never differ from what the window checks.
// Run by scripts/gen.sh.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyticsCatalog, appAgentPrompt, commonAnalyticsComponents, componentDocs } from "@surfaces-ui/spec";

const out = fileURLToPath(new URL("../../internal/agentfiles/", import.meta.url));
await mkdir(out, { recursive: true });
// The prompt is written for an app with no operations. A Studio project's operations are made in the conversation
// (write_operations), so the sentence that rules them out is replaced by where they come from.
const none = "- A `RecordForm` saves by running an operation. This app was given none, so do not use one: show the record with bindings to `/@record/page`.";
const ours =
  "- A `RecordForm` saves by running an operation, and a Button's `run` action runs one. The project's operations are what `list_operations` returns; make the one you need with `write_operations` first, then list its id in the app document's `operations` (an array of ids beside `pages`). Only listed operations may be run.";
const written = appAgentPrompt(analyticsCatalog, { dialect: "DuckDB", dataTools: true, components: commonAnalyticsComponents });
if (!written.includes(none)) throw new Error("The app prompt no longer has the sentence about operations this script replaces. Read the new prompt and change this script.");
const prompt = written.replace(none, ours);
const docs = Object.fromEntries(Object.keys(analyticsCatalog.components).map((name) => [name, componentDocs(analyticsCatalog, [name])]));
await writeFile(`${out}app-prompt.md`, `${prompt.trim()}\n`);
await writeFile(`${out}component-docs.json`, `${JSON.stringify(docs, null, 1)}\n`);
console.log(`agent files: a prompt of ${prompt.length} characters and ${Object.keys(docs).length} components (catalog ${analyticsCatalog.id})`);
