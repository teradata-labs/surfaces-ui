import type { RunnableTool } from "./tools.js";

/** One problem in an app document: where it is (a JSON path) and what is wrong. */
export interface AppProblem {
  path: string;
  message: string;
}

export interface AppToolOptions {
  /**
   * Every problem in the document, or none: `validateApp(app, catalog)` with `parseApp` from `@surfaces-ui/spec`.
   * This package does not depend on the catalog, so the host passes the check. It may answer later (a promise), so a
   * check can also ask the data: `validateAppData(app, catalog, dataSource)` for a source, a table or a column that
   * is not there. For an app that may run operations, give `validateApp` the server's
   * definitions (`appOperationChecks(definitions)` from `@surfaces-ui/spec`), so an operation the server does not
   * have, or an argument it does not take, goes back to the model to fix.
   */
  check(app: unknown): AppProblem[] | Promise<AppProblem[]>;
  /** Given each app that passes, to keep, show or run. What it returns is told to the model (a link, a version). */
  onApp(app: unknown): void | string | Promise<void | string>;
}

/**
 * `write_app`: the model sends a whole app document; it is checked, and every problem goes back to the model as the
 * tool's error so it fixes them in the same turn. Only an app with none reaches `onApp`. The system prompt is
 * `appAgentPrompt` from `@surfaces-ui/spec`.
 */
export function appTool(options: AppToolOptions): RunnableTool {
  return {
    name: "write_app",
    description:
      "Sends the whole app document: its pages on routes, its shared state and its navigation. It is checked; if there are problems, fix every one and send the whole app again.",
    inputSchema: {
      type: "object",
      properties: { app: { type: "object", description: "The app document, as the system prompt describes." } },
      required: ["app"],
      additionalProperties: false,
    },
    run: async (input) => {
      const app = (input as { app?: unknown } | undefined)?.app;
      if (!app || typeof app !== "object") throw new Error("Send the app as `app`: one JSON object.");
      const problems = await options.check(app);
      if (problems.length > 0) {
        const shown = problems.slice(0, 40);
        throw new Error(
          `The app was not kept. Fix these and send it again:\n${shown.map((p) => `- ${p.path}: ${p.message}`).join("\n")}${problems.length > shown.length ? `\n…and ${problems.length - shown.length} more.` : ""}`,
        );
      }
      const told = await options.onApp(app);
      const pages = Array.isArray((app as { pages?: unknown }).pages) ? ((app as { pages: { route?: unknown }[] }).pages.map((p) => p.route).filter((r) => typeof r === "string") as string[]) : [];
      return { kept: true, routes: pages, ...(typeof told === "string" && told ? { note: told } : {}) };
    },
  };
}
