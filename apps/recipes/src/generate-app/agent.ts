import Anthropic from "@anthropic-ai/sdk";
import { type AgentBackend, appTool, componentDocsTool, dataTools } from "@surfaces-ui/agent";
import { type Effort, anthropicAgent } from "@surfaces-ui/agent-anthropic";
import type { DataSource } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog, appAgentPrompt, commonAnalyticsComponents, componentDocs, parseApp, validateApp } from "@surfaces-ui/spec";

/** Every problem in an app the model sent: its shape first, then routes, links, bindings and each component. */
export function appProblems(app: unknown) {
  const parsed = parseApp(app);
  return "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
}

export interface AppAgentOptions {
  /** Default `claude-sonnet-5-5`. */
  model?: string;
  effort?: Effort;
  /** The sources the model may look at. Default: every source. */
  sourceIds?: string[];
  /** Model calls in one turn before it is stopped. Default 8. */
  maxSteps?: number;
  /** Told of every `write_app` call and the problems it had (none when the app was kept). */
  onCheck?(problems: { path: string; message: string }[]): void;
}

/**
 * Claude writing whole apps. It looks at the data with `list_tables` and `describe_table`, reads any component it
 * was not given in full with `component_docs`, and sends the app with `write_app`. An app with problems goes back
 * to Claude to fix in the same turn; only one with none reaches `onApp`, to save, show or run.
 */
export function appAgent(dataSource: DataSource, onApp: (app: AppDocument) => void | string | Promise<void | string>, client: Anthropic = new Anthropic(), options: AppAgentOptions = {}): AgentBackend {
  const check = (app: unknown) => {
    const problems = appProblems(app);
    options.onCheck?.(problems);
    return problems;
  };
  return anthropicAgent({
    client,
    ...(options.model ? { model: options.model } : {}),
    ...(options.effort ? { effort: options.effort } : {}),
    ...(options.maxSteps ? { maxSteps: options.maxSteps } : {}),
    system: appAgentPrompt(analyticsCatalog, { dialect: "DuckDB", dataTools: true, components: commonAnalyticsComponents }),
    tools: [
      ...dataTools(dataSource, options.sourceIds ? { sourceIds: options.sourceIds } : {}),
      componentDocsTool({ names: Object.keys(analyticsCatalog.components), docs: (names) => componentDocs(analyticsCatalog, names) }),
      appTool({ check, onApp: (app) => onApp((parseApp(app) as { app: AppDocument }).app) }),
    ],
  });
}
