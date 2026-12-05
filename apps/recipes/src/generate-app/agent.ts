import Anthropic from "@anthropic-ai/sdk";
import { type AgentBackend, appTool, componentDocsTool, dataTools } from "@surfaces-ui/agent";
import { anthropicAgent } from "@surfaces-ui/agent-anthropic";
import type { DataSource } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog, appAgentPrompt, commonAnalyticsComponents, componentDocs, parseApp, validateApp } from "@surfaces-ui/spec";

/** Every problem in an app the model sent: its shape first, then routes, links, bindings and each component. */
export function appProblems(app: unknown) {
  const parsed = parseApp(app);
  return "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
}

/**
 * Claude writing whole apps. It looks at the data with `list_tables` and `describe_table`, reads any component it
 * was not given in full with `component_docs`, and sends the app with `write_app`. An app with problems goes back
 * to Claude to fix in the same turn; only one with none reaches `onApp`, to save, show or run.
 */
export function appAgent(dataSource: DataSource, onApp: (app: AppDocument) => void | string | Promise<void | string>, client: Anthropic = new Anthropic()): AgentBackend {
  return anthropicAgent({
    client,
    system: appAgentPrompt(analyticsCatalog, { dialect: "DuckDB", dataTools: true, components: commonAnalyticsComponents }),
    tools: [
      ...dataTools(dataSource),
      componentDocsTool({ names: Object.keys(analyticsCatalog.components), docs: (names) => componentDocs(analyticsCatalog, names) }),
      appTool({ check: appProblems, onApp: (app) => onApp((parseApp(app) as { app: AppDocument }).app) }),
    ],
  });
}
