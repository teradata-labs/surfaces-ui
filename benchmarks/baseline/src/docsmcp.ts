// A stdio MCP server with exactly one tool, `component_docs`, for the benchmark's docs mode. It is the library's own
// `componentDocsTool` (description and input schema as shipped) over the library's own `componentDocs` for the analytics
// catalog, and nothing else: no `instructions`, no resources, no prompts, no other tools, so Claude Code adds nothing
// to the model's context but that one tool definition. Plain node, no MCP SDK: the wire is newline-delimited JSON-RPC.
import { componentDocsTool } from "@surfaces-ui/agent";
import { analyticsCatalog, componentDocs } from "@surfaces-ui/spec";
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { elementDocs } from "./elementdocs.ts";

/** `--elements`: the call is for a page of custom elements, so each component is returned with its example as a tag too. */
const asElements = process.argv.includes("--elements");

/** The names the tool accepts: every component of the catalog, as the library's own host (apps/recipes generate-app) passes them. */
export const DOCS_NAMES = Object.keys(analyticsCatalog.components);

const tool = componentDocsTool({ names: DOCS_NAMES, docs: (names) => (asElements ? [...new Set(names)].slice(0, 8).map((name) => elementDocs(name)).join("\n\n") : componentDocs(analyticsCatalog, names)) });

/** What `tools/list` answers: the one tool, exactly as the library defines it. */
export const DOCS_TOOL_DEFINITION = { name: tool.name, description: tool.description, inputSchema: tool.inputSchema };

export const SERVER_NAME = "surfaces_docs";
const FALLBACK_PROTOCOL = "2025-06-18";

type Json = Record<string, unknown>;

/** `--log <file>`: where the server notes that its tool list was asked for and each call it answered, one JSON object per line, so the harness can tell the tool was offered. */
const logFile = (() => {
  const at = process.argv.indexOf("--log");
  return at > 1 ? process.argv[at + 1] : undefined;
})();
const note = (event: Json) => {
  if (logFile) appendFileSync(logFile, `${JSON.stringify({ at: Date.now(), ...event })}\n`);
};
type Request = { jsonrpc?: string; id?: number | string | null; method?: string; params?: Json };

/** One tool result: text, or an error the model sees (a name outside the list is refused, as a schema-checking server would). */
export async function callTool(args: unknown): Promise<{ content: { type: "text"; text: string }[]; isError?: boolean }> {
  const names = (args as { names?: unknown } | undefined)?.names;
  try {
    if (Array.isArray(names)) {
      const unknown = names.filter((n) => typeof n === "string" && !DOCS_NAMES.includes(n));
      if (unknown.length > 0) throw new Error(`Not in the catalog: ${unknown.join(", ")}. Components: ${DOCS_NAMES.join(", ")}.`);
    }
    return { content: [{ type: "text", text: String(await tool.run(args as never, undefined as never)) }] };
  } catch (error) {
    return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
  }
}

/** The answer to one JSON-RPC message, or undefined for a notification. */
export async function handle(message: Request): Promise<Json | undefined> {
  const reply = (result: Json): Json => ({ jsonrpc: "2.0", id: message.id ?? null, result });
  const fail = (code: number, text: string): Json => ({ jsonrpc: "2.0", id: message.id ?? null, error: { code, message: text } });
  if (message.id === undefined || message.id === null) return undefined; // notifications/initialized and the like
  switch (message.method) {
    case "initialize":
      return reply({ protocolVersion: typeof message.params?.protocolVersion === "string" ? message.params.protocolVersion : FALLBACK_PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: SERVER_NAME, version: "0.0.0" } });
    case "ping":
      return reply({});
    case "tools/list":
      note({ ev: "list" });
      return reply({ tools: [DOCS_TOOL_DEFINITION] });
    case "tools/call": {
      if (message.params?.name !== DOCS_TOOL_DEFINITION.name) return fail(-32602, `Unknown tool: ${String(message.params?.name)}`);
      const answer = await callTool(message.params.arguments);
      const asked = (message.params.arguments as { names?: unknown } | undefined)?.names;
      note({ ev: "call", names: Array.isArray(asked) ? asked.filter((n) => typeof n === "string") : [], chars: answer.content[0]?.text.length ?? 0, isError: answer.isError === true });
      return reply(answer);
    }
    default:
      return fail(-32601, `Method not found: ${String(message.method)}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Answers go out in the order the requests came in.
  let queue: Promise<void> = Promise.resolve();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    queue = queue.then(async () => {
      try {
        const out = await handle(JSON.parse(line) as Request);
        if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
      } catch {
        process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      }
    });
  });
  lines.on("close", () => void queue.then(() => process.exit(0)));
}
