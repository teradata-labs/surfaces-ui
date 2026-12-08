// Writes what an agent is told about app documents, from the Surfaces UI catalog this window draws with, so the
// prompt and the component documentation the Go process hands out can never differ from what the window checks.
// Run by scripts/gen.sh.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyticsCatalog, appAgentPrompt, commonAnalyticsComponents, componentDocs } from "@surfaces-ui/spec";

const out = fileURLToPath(new URL("../../internal/agentfiles/", import.meta.url));
await mkdir(out, { recursive: true });
const prompt = appAgentPrompt(analyticsCatalog, { dialect: "DuckDB", dataTools: true, components: commonAnalyticsComponents });
const docs = Object.fromEntries(Object.keys(analyticsCatalog.components).map((name) => [name, componentDocs(analyticsCatalog, [name])]));
await writeFile(`${out}app-prompt.md`, `${prompt.trim()}\n`);
await writeFile(`${out}component-docs.json`, `${JSON.stringify(docs, null, 1)}\n`);
console.log(`agent files: a prompt of ${prompt.length} characters and ${Object.keys(docs).length} components (catalog ${analyticsCatalog.id})`);
