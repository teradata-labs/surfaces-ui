import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { estimateTokens } from "./cost.ts";

const tokensOfChars = (chars: number) => Math.ceil(chars / 3); // `estimateTokens` is chars / 3

/** Docs mode (`--docs-tool`): the Surfaces side's model may call the library's `component_docs` tool, and nothing else. */
export const DOCS_SERVER = "surfaces_docs";
export const DOCS_TOOL = "component_docs";
/** The tool's name as Claude Code knows it, and the only one allowed. */
export const DOCS_TOOL_ID = `mcp__${DOCS_SERVER}__${DOCS_TOOL}`;
export const DOCS_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "docsmcp.ts");

/** The MCP configuration that starts the docs server under the node running the harness (which runs `.ts` itself). */
export const docsConfig = (script = DOCS_SCRIPT, node = process.execPath, log?: string, elements = false) => ({ mcpServers: { [DOCS_SERVER]: { type: "stdio", command: node, args: [script, ...(log ? ["--log", log] : []), ...(elements ? ["--elements"] : [])] } } });

/** Writes the configuration to a file in `dir` (Claude Code's `--mcp-config` takes a file or a string); returns its path. With `name`, the file and the server's own log (`<name>.log`) are named for one call. */
export function writeDocsConfig(dir: string, script = DOCS_SCRIPT, node = process.execPath, name = "docs-mcp", elements = false): { file: string; log: string } {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.json`);
  const log = path.join(dir, `${name}.log`);
  writeFileSync(file, JSON.stringify(docsConfig(script, node, log, elements)));
  rmSync(log, { force: true });
  return { file, log };
}

/** What the server itself noted: whether Claude Code asked for the tool list (the tool was offered) and the calls it answered. */
export function readDocsLog(text: string): { offered: boolean; calls: DocsCall[] } {
  const events = text.split("\n").filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l) as { ev?: string; names?: string[]; chars?: number; isError?: boolean }];
    } catch {
      return [];
    }
  });
  return { offered: events.some((e) => e.ev === "list"), calls: events.filter((e) => e.ev === "call").map((e) => ({ names: e.names ?? [], resultChars: e.chars ?? 0, isError: e.isError === true })) };
}

/** One call of the tool as the transcript shows it. */
export interface DocsCall {
  /** The names asked for, as sent. */
  names: string[];
  resultChars: number;
  isError: boolean;
}

/** What a docs-mode call records: the tool calls of the turn, and what their results added to the context. */
export interface DocsUse {
  /** The server was asked for its tool list: the tool was offered to the model. */
  offered: boolean;
  /** The calls the server itself answered; equal to `calls` unless the transcript and the server disagree. */
  serverCalls?: number;
  /** How the call was isolated: docs mode runs with `--restricted` where the other calls have `--safe-mode`. */
  isolation: "restricted";
  calls: number;
  errors: number;
  /** Every name asked for, in order, repeats kept. */
  names: string[];
  resultChars: number;
  /** `estimateTokens` of each result: an estimate; the real cost is in `usage` and `usd`. */
  resultTokensEst: number;
  perCall: DocsCall[];
}

type Block = { type?: string; id?: string; name?: string; input?: { names?: unknown }; tool_use_id?: string; content?: unknown; is_error?: boolean; text?: string };
type Row = { type?: string; isMeta?: boolean; message?: { id?: string; content?: unknown } };

export const parseRows = (jsonl: string): Row[] =>
  jsonl.split("\n").filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l) as Row];
    } catch {
      return [];
    }
  });

const blocks = (r: Row): Block[] => (Array.isArray(r.message?.content) ? (r.message!.content as Block[]) : []);
/** A user row that only carries tool results: the harness answering the model, not a person's message. */
export const isToolResultRow = (r: Row) => r.type === "user" && blocks(r).length > 0 && blocks(r).every((b) => b.type === "tool_result");
/** The rows that are real user messages (what `turn` counts in `joinContinuation`). */
export const isRealUser = (r: Row) => r.type === "user" && !r.isMeta && !isToolResultRow(r);

const resultText = (b: Block): string => (typeof b.content === "string" ? b.content : Array.isArray(b.content) ? (b.content as Block[]).map((p) => p.text ?? "").join("") : "");

/** The rows of one turn (default the last): from its real user message to the next one. */
export function turnRows(rows: Row[], turn?: number): Row[] {
  const users = rows.flatMap((r, i) => (isRealUser(r) ? [i] : []));
  const at = turn === undefined ? users.length - 1 : turn;
  const start = users[at];
  return start === undefined ? [] : rows.slice(start + 1, users[at + 1] ?? rows.length);
}

/** The calls of the docs tool in one turn of a session transcript, each with the size of its result. */
export function docsCallsOf(jsonl: string, turn?: number): DocsUse {
  const rows = turnRows(parseRows(jsonl), turn);
  const asked = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.type !== "assistant") continue;
    for (const b of blocks(r)) {
      if (b.type === "tool_use" && b.name === DOCS_TOOL_ID && b.id && !seen.has(b.id)) {
        seen.add(b.id);
        asked.set(b.id, Array.isArray(b.input?.names) ? b.input!.names.filter((n): n is string => typeof n === "string") : []);
      }
    }
  }
  const perCall: DocsCall[] = [];
  for (const r of rows) {
    if (!isToolResultRow(r)) continue;
    for (const b of blocks(r)) if (b.tool_use_id && asked.has(b.tool_use_id)) perCall.push({ names: asked.get(b.tool_use_id)!, resultChars: resultText(b).length, isError: b.is_error === true });
  }
  // A call with no result row (the run ended first) still counts, with no result.
  const answered = new Set(rows.filter(isToolResultRow).flatMap((r) => blocks(r).map((b) => b.tool_use_id)));
  for (const [id, names] of asked) if (!answered.has(id)) perCall.push({ names, resultChars: 0, isError: true });
  const resultChars = perCall.reduce((n, c) => n + c.resultChars, 0);
  return { offered: true, isolation: "restricted", calls: perCall.length, errors: perCall.filter((c) => c.isError).length, names: perCall.flatMap((c) => c.names), resultChars, resultTokensEst: tokensOfChars(resultChars), perCall };
}

/** Tools Claude Code called in one turn that are not the docs tool: there must be none (the tool is the only one allowed). */
export function otherToolCalls(jsonl: string, turn?: number): string[] {
  return turnRows(parseRows(jsonl), turn).flatMap((r) => (r.type === "assistant" ? blocks(r).filter((b) => b.type === "tool_use" && b.name !== DOCS_TOOL_ID).map((b) => b.name ?? "?") : []));
}

/** What a run records about the mode: `null` when off. The definition hash lets a later run tell that the tool changed. */
export function docsRecord(on: boolean, definition?: { name: string; description: string; inputSchema: unknown }, names?: readonly string[]): Record<string, unknown> | null {
  if (!on) return null;
  return { isolation: "--restricted in place of --safe-mode (safe mode loads no MCP server); ENABLE_TOOL_SEARCH=false; --strict-mcp-config, --tools \"\", --setting-sources \"\" as on every call", allowed: DOCS_TOOL_ID, server: DOCS_SERVER, tool: DOCS_TOOL_ID, sides: ["surfaces", "elements"], names: names?.length ?? null, descriptionChars: definition?.description.length ?? null, schemaChars: definition ? JSON.stringify(definition.inputSchema).length : null, definitionTokensEst: definition ? estimateTokens(JSON.stringify(definition)) : null };
}
