import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { BudgetStop, Ledger, type Usage, estimateCall, estimateTokens } from "./cost.ts";
import { DOCS_TOOL_ID, type DocsUse, docsCallsOf, isRealUser, isToolResultRow, otherToolCalls, parseRows, readDocsLog, writeDocsConfig } from "./docs.ts";
import { type Secrets, redact } from "./env.ts";
import { type Message, type Model, type ModelReply, type ModelRequest, backoffSeconds } from "./gateway.ts";

/** The models this route runs: the baseline, the lesser, and Opus 5.5 where the gateway route has `gpt-6-luna`. */
export const CLAUDE_CODE_MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"];

/**
 * The emptiest system prompt the CLI takes for a side that has none on the API route. An empty `--system-prompt` is
 * accepted (the probe records what the CLI still puts on the wire), so this is empty.
 */
export const EMPTY_SYSTEM_PROMPT = "";

export type Route = "gateway" | "claude-code" | "files";
export const routeOf = (v: string | undefined): Route => (v === "claude-code" || v === "files" ? v : "gateway");

/** The scratch folder every call runs in: empty and outside any repo, so no CLAUDE.md or AGENTS.md can be found above it. */
export const scratchDir = (base = tmpdir()): string => path.join(base, "baseline-claude-code-scratch");

export interface ArgsOptions {
  model: string;
  /** The system prompt that replaces Claude Code's own; the empty string for the emptiest. */
  systemPrompt: string;
  /** Keep this session on disk so a later step can resume it; else nothing is saved. */
  session?: { id: string; resume: boolean };
  /**
   * Docs mode: the model may call the one tool of the MCP server in this file, and nothing else. The call runs with
   * `--restricted` in place of `--safe-mode`, which loads no MCP server at all (measured on the stand-in API).
   */
  docs?: { mcpConfigFile: string };
}

/**
 * The arguments of one `claude -p` call. No tools, no MCP servers, no skills or plugins or hooks (`--safe-mode`), none
 * of the user's settings (`--setting-sources ""`: safe mode alone still reads `additionalDirectories` from them), the
 * system prompt replaced, JSON out. The prompt itself goes in on stdin, so its size is not limited by the command line.
 * Never a permission-skipping flag, never `--bare` (it needs an API key), never a new config folder (the sign-in lives there).
 */
/**
 * Each model's effort when a Messages API request leaves it out, which is what the gateway route sends (nothing).
 * Claude Code sends `medium` for every model, so this route names the API's default to match: `high` on Sonnet 5.5,
 * `medium` on Haiku 5.5 and Opus 5.5 (claude-api skill, Thinking & Effort, cached 2026-11-03). Thinking needs no
 * setting: on all three, a request without `thinking` runs adaptive thinking, as Claude Code does.
 */
export const API_DEFAULT_EFFORT: Record<string, "low" | "medium" | "high"> = { "claude-sonnet-5-5": "high", "claude-haiku-5-5": "medium", "claude-opus-5-5": "medium" };

export function buildArgs(o: ArgsOptions): string[] {
  const effort = API_DEFAULT_EFFORT[o.model];
  const mcp = o.docs ? [o.docs.mcpConfigFile, "--allowedTools", DOCS_TOOL_ID, "--restricted"] : ['{"mcpServers":{}}', "--safe-mode"];
  const args = ["-p", "--output-format", "json", "--model", o.model, ...(effort ? ["--effort", effort] : []), "--tools", "", "--strict-mcp-config", "--mcp-config", ...mcp, "--setting-sources", "", "--system-prompt", o.systemPrompt];
  if (!o.session) args.push("--no-session-persistence");
  else args.push(o.session.resume ? "--resume" : "--session-id", o.session.id);
  return args;
}

/** The environment a call runs with: the caller's, minus everything that is Claude Code's or Anthropic's (a parent session's variables would change what the child does), plus the output limit. */
export function buildEnv(base: NodeJS.ProcessEnv, maxTokens: number, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(base)) if (!/^(CLAUDE|ANTHROPIC|MCP_)/i.test(k)) env[k] = v;
  env.CLAUDE_CODE_MAX_OUTPUT_TOKENS = String(maxTokens);
  // No "# Environment" block (the working directory, platform, shell, scratchpad advice) and no auto-memory in what the model is shown.
  env.CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO = "1";
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1";
  // The API's default 5-minute cache, as the gateway route marks it; Claude Code would otherwise write 1-hour entries at 2x input.
  env.CLAUDE_CODE_PROMPT_CACHE_TTL = "5m";
  return { ...env, ...extra };
}

export interface ClaudeResult {
  text: string;
  isError: boolean;
  /** HTTP status of the API error, when there was one. */
  apiStatus: number | null;
  usage: Usage;
  /** `total_cost_usd`: API-equivalent dollars of plan usage, not a bill. */
  usd: number | undefined;
  durationMs: number;
  stopReason: string | null;
  sessionId: string;
  answeredBy: string;
  /** Usage by a model other than the one asked for (a title or summary call): harness overhead, not the eval. */
  overhead: { model: string; usd: number; tokens: number }[];
}

/** Reads the JSON `claude -p --output-format json` prints. */
export function parseResult(stdout: string, asked: string): ClaudeResult {
  const json = JSON.parse(stdout) as {
    result?: string;
    is_error?: boolean;
    api_error_status?: number | null;
    usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
    total_cost_usd?: number;
    duration_ms?: number;
    stop_reason?: string | null;
    session_id?: string;
    modelUsage?: Record<string, { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number; costUSD?: number }>;
  };
  const u = json.usage ?? {};
  const models = Object.keys(json.modelUsage ?? {});
  const overhead = Object.entries(json.modelUsage ?? {})
    .filter(([m]) => m !== asked)
    .map(([model, v]) => ({ model, usd: v.costUSD ?? 0, tokens: (v.inputTokens ?? 0) + (v.outputTokens ?? 0) + (v.cacheReadInputTokens ?? 0) + (v.cacheCreationInputTokens ?? 0) }));
  return {
    text: json.result ?? "",
    isError: json.is_error === true,
    apiStatus: json.api_error_status ?? null,
    usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
    usd: typeof json.total_cost_usd === "number" ? json.total_cost_usd : undefined,
    durationMs: json.duration_ms ?? 0,
    stopReason: json.stop_reason ?? null,
    sessionId: json.session_id ?? "",
    answeredBy: models.includes(asked) ? asked : (models[0] ?? asked),
    overhead,
  };
}

/** Failures worth another try on this route: the plan's rate limit and the API being overloaded. */
export function isRetryableCli(result: Pick<ClaudeResult, "isError" | "apiStatus" | "text">): boolean {
  if (!result.isError) return false;
  return result.apiStatus === 429 || result.apiStatus === 529 || (result.apiStatus !== null && result.apiStatus >= 500) || /rate.?limit|overloaded|usage limit|try again/i.test(result.text);
}

/**
 * When a reply reaches the output limit, Claude Code adds a hidden "Output token limit hit. Resume directly" message and the
 * model carries on, up to a few times; the JSON result then holds only the LAST piece. This joins the pieces of the last turn
 * from the session's transcript: every assistant text after the real user message of that turn (the last, by default), in order. A piece that begins with a
 * fresh code fence while the text so far has an unclosed one is the model re-opening the fence to continue: the fence line is dropped.
 */
export function joinContinuation(jsonl: string, turn?: number): { text: string; pieces: number } | undefined {
  type Row = { type?: string; isMeta?: boolean; message?: { id?: string; stop_reason?: string; content?: unknown } };
  const rows = parseRows(jsonl) as Row[];
  // A user row that only carries tool results is the harness answering the model, not a message of the conversation.
  const users = rows.flatMap((r, i) => (isRealUser(r) ? [i] : []));
  const at = turn === undefined ? users.length - 1 : turn;
  const lastUser = users[at] ?? -1;
  if (lastUser < 0) return undefined;
  const byMessage = new Map<string, string>();
  const end = users[at + 1] ?? rows.length;
  // With tool calls in the turn, the answer is what the model wrote after the last tool result: text before it is chatter between calls.
  let from = lastUser + 1;
  for (let i = from; i < end; i++) if (isToolResultRow(rows[i]!)) from = i + 1;
  for (const r of rows.slice(from, end)) {
    if (r.type !== "assistant" || !Array.isArray(r.message?.content)) continue;
    const text = (r.message!.content as { type?: string; text?: string }[]).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    const id = r.message!.id ?? `row${byMessage.size}`;
    // A piece that spent the whole limit on thinking has no text but is still a piece the model continued from.
    if (!text) {
      if (r.message!.stop_reason === "max_tokens") byMessage.set(id, byMessage.get(id) ?? "");
      continue;
    }
    byMessage.set(id, (byMessage.get(id) ?? "") + text);
  }
  const pieces = [...byMessage.values()];
  if (pieces.length === 0) return undefined;
  let out = pieces[0]!;
  for (const piece of pieces.slice(1)) {
    const open = (out.match(/^```/gm) ?? []).length % 2 === 1;
    out += open ? piece.replace(/^```[A-Za-z0-9_-]*\n/, "") : piece;
  }
  return { text: out, pieces: pieces.length };
}

/** The system prompt, and the conversation after it: the messages as text, which is all this route carries. */
export function splitMessages(messages: Message[]): { system: string | undefined; turns: { role: "user" | "assistant"; text: string }[] } {
  const text = (m: Message) => (typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join("\n"));
  const system = messages.filter((m) => m.role === "system").map(text).join("\n\n");
  return { system: messages.some((m) => m.role === "system") ? system : undefined, turns: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role as "user" | "assistant", text: text(m) })) };
}

const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);

/** Where Claude Code keeps a session's transcript: under the config folder, in a folder named for the working directory. */
export function transcriptPath(cwd: string, sessionId: string, home = process.env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), ".claude")): string {
  return path.join(home, "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"), `${sessionId}.jsonl`);
}

export interface RunArgs {
  args: string[];
  stdin: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
}
export type Runner = (run: RunArgs) => Promise<{ stdout: string; stderr: string; code: number | null }>;

/** Runs the CLI and collects what it prints. */
export const spawnRunner: Runner = (run) =>
  new Promise((resolve, reject) => {
    const child = spawn("claude", run.args, { cwd: run.cwd, env: run.env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("error", reject);
    child.on("close", (code) => resolve({ stdout, stderr, code }));
    child.stdin.end(run.stdin);
  });

export interface ClaudeCodeOptions {
  ledger: Ledger;
  secrets: Secrets;
  /** Where the map of conversations to sessions is kept, so a stopped run resumes its chains. */
  stateFile: string;
  cwd?: string;
  runner?: Runner;
  maxAttempts?: number;
  sleep?: (seconds: number) => Promise<void>;
  env?: NodeJS.ProcessEnv;
  /** Variables added after the clean-up (the probe points `ANTHROPIC_BASE_URL` at a stand-in API). */
  extraEnv?: Record<string, string>;
  /** Where Claude Code keeps its sessions (default `~/.claude`, or `CLAUDE_CONFIG_DIR`). */
  configHome?: string;
  /** Docs mode: a request marked `meta.docs` (the Surfaces side) is run with the component-docs tool. */
  docsTool?: boolean;
  /** Where each docs-mode call's MCP configuration and server log are written (default beside the state file). */
  docsDir?: string;
}

interface SessionEntry {
  id: string;
  /** Which chain it belongs to, for deleting it when the chain is done. */
  chain: string;
}

/**
 * The `claude-code` route: the same `Model` as the gateway, answered by headless Claude Code on the user's own sign-in.
 *
 * A single message is one call with nothing saved. A conversation (an edit, or a step of a chain) is a session: the
 * first call makes one (`--session-id`), each later call resumes it (`--resume`), so the model sees the real prior
 * turns, its own replies as it wrote them. The map from "the conversation so far" to its session is kept in a file so
 * a stopped run goes on where it was; `endChain` deletes the chain's transcripts when the chain is finished.
 */
export class ClaudeCodeModel implements Model {
  private readonly options: ClaudeCodeOptions;
  private readonly sessions: Record<string, SessionEntry>;
  /** What the last call sent, for the probe to show: the arguments (the prompt is not in them) and the stdin text. */
  last: { args: string[]; stdin: string } | undefined;

  constructor(options: ClaudeCodeOptions) {
    this.options = options;
    this.sessions = existsSync(options.stateFile) ? (JSON.parse(readFileSync(options.stateFile, "utf8")) as Record<string, SessionEntry>) : {};
  }

  private get cwd() {
    const cwd = this.options.cwd ?? scratchDir();
    mkdirSync(cwd, { recursive: true });
    // The real path: Claude Code files a session under the folder it resolved (on macOS /var is /private/var), so the transcript is found there.
    return realpathSync(cwd);
  }
  private save() {
    mkdirSync(path.dirname(this.options.stateFile), { recursive: true });
    writeFileSync(this.options.stateFile, JSON.stringify(this.sessions, null, 1));
  }

  async call(request: ModelRequest): Promise<ModelReply> {
    const { ledger, secrets } = this.options;
    const { system, turns } = splitMessages(request.messages);
    const last = turns.at(-1);
    if (!last || last.role !== "user") throw new Error("The last message of a request must be the user's.");
    const prompt = turns.slice(0, -1);
    const wantsSession = request.kind === "build" || request.kind === "edit" || request.kind === "live";
    const chain = request.meta?.chain ?? request.id;
    const estimate = estimateCall(request.model, estimateTokens(JSON.stringify(request.messages)), request.maxTokens);
    if (!ledger.reserve(estimate)) throw new BudgetStop(ledger.spent + ledger.reserved, estimate, ledger.ceiling);

    const useDocs = this.options.docsTool === true && request.meta?.docs === true;
    if (useDocs && !wantsSession) {
      ledger.release(estimate);
      throw new Error("Docs mode needs the session transcript, so it runs only for a build, an edit or a live call.");
    }
    // The session this conversation continues, found by the exact history before the last message.
    const key = hashOf({ system, prompt, model: request.model, ...(useDocs ? { docs: true } : {}) });
    const resumed = prompt.length > 0 ? this.sessions[key] : undefined;
    if (prompt.length > 0 && !resumed) {
      ledger.release(estimate);
      throw new Error("The earlier steps of this conversation are not on disk as a Claude Code session, so the model cannot be shown them as they were. Run the chain from its build.");
    }
    const session = wantsSession ? { id: resumed?.id ?? randomUUID(), resume: !!resumed } : undefined;
    const docsFiles = useDocs ? writeDocsConfig(this.options.docsDir ?? path.join(path.dirname(this.options.stateFile), "docs-mcp"), undefined, undefined, request.id.replace(/[^A-Za-z0-9._-]/g, "_"), request.meta?.side === "elements") : undefined;
    const args = buildArgs({ model: request.model, systemPrompt: system ?? EMPTY_SYSTEM_PROMPT, ...(session ? { session } : {}), ...(docsFiles ? { docs: { mcpConfigFile: docsFiles.file } } : {}) });
    const run = this.options.runner ?? spawnRunner;
    // The tool is named to the model itself: tool search would put a placeholder on the wire and defer it.
    const env = buildEnv(this.options.env ?? process.env, request.maxTokens, { ...this.options.extraEnv, ...(useDocs ? { ENABLE_TOOL_SEARCH: "false" } : {}) });
    const sleep = this.options.sleep ?? ((s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)));
    const max = this.options.maxAttempts ?? 4;
    this.last = { args, stdin: last.text };
    let failure = "";
    for (let attempt = 1; attempt <= max; attempt++) {
      const started = Date.now();
      let out: { stdout: string; stderr: string; code: number | null };
      try {
        out = await run({ args, stdin: last.text, cwd: this.cwd, env });
      } catch (error) {
        ledger.release(estimate);
        throw new Error(redact(`Could not run claude: ${error instanceof Error ? error.message : String(error)}`, secrets));
      }
      let result: ClaudeResult | undefined;
      try {
        result = parseResult(out.stdout, request.model);
      } catch {
        failure = `claude printed no result (exit ${out.code}): ${redact(out.stderr || out.stdout, secrets).slice(0, 300)}`;
      }
      if (result && !result.isError) {
        // A reply over the limit was continued by Claude Code and the result holds only its last piece: join the pieces from the transcript.
        let continued: number | undefined;
        let docs: DocsUse | undefined;
        const file = session ? transcriptPath(this.cwd, session.id, this.options.configHome) : "";
        if (docsFiles) {
          // Docs mode: the server must have been asked for its tool (else the model was not offered it and this is not a docs-mode result),
          // the calls are read from the transcript and checked against the server's own log, and no other tool may have run.
          const log = existsSync(docsFiles.log) ? readDocsLog(readFileSync(docsFiles.log, "utf8")) : { offered: false, calls: [] };
          if (!log.offered) {
            ledger.release(estimate);
            throw new Error("The docs tool was not offered: Claude Code never asked the docs server for its tool list, so this call did not run in docs mode.");
          }
          if (!existsSync(file)) {
            ledger.release(estimate);
            throw new Error("Docs mode could not read the session transcript, so the tool calls cannot be counted.");
          }
          const jsonl = readFileSync(file, "utf8");
          const others = otherToolCalls(jsonl);
          if (others.length > 0) {
            ledger.release(estimate);
            throw new Error(`The model called a tool other than the docs tool (${[...new Set(others)].join(", ")}); that must not happen.`);
          }
          docs = { ...docsCallsOf(jsonl), serverCalls: log.calls.length };
          // Usage is summed over the tool turns, so it can pass the limit without a continuation; only a transcript with two pieces says so.
          const joined = result.usage.output > request.maxTokens ? joinContinuation(jsonl) : undefined;
          if (joined && joined.pieces >= 2) {
            result.text = joined.text;
            continued = joined.pieces - 1;
          }
        } else if (session && result.usage.output > request.maxTokens) {
          const joined = existsSync(file) ? joinContinuation(readFileSync(file, "utf8")) : undefined;
          if (!joined || joined.pieces < 2) {
            // The call was made and paid for: book its cost even though the reply is refused.
            ledger.settle(estimate, { id: request.id, model: request.model, kind: request.kind, usd: result.usd, source: "claude-code", input: result.usage.input + result.usage.cacheRead + result.usage.cacheWrite, output: result.usage.output });
            throw new Error("The reply went over the output limit and Claude Code continued it, but its pieces could not be read back from the session, so the reply is not whole.");
          }
          result.text = joined.text;
          continued = joined.pieces - 1;
        }
        const seconds = result.durationMs > 0 ? result.durationMs / 1000 : (Date.now() - started) / 1000;
        ledger.settle(estimate, { id: request.id, model: request.model, kind: request.kind, usd: result.usd, source: "claude-code", input: result.usage.input + result.usage.cacheRead + result.usage.cacheWrite, output: result.usage.output });
        if (session) {
          // The conversation now ends with this reply: the next step finds the session by it.
          this.sessions[hashOf({ system, prompt: [...prompt, last, { role: "assistant", text: result.text }], model: request.model, ...(useDocs ? { docs: true } : {}) })] = { id: session.id, chain };
          this.save();
        }
        return { text: result.text, usage: result.usage, seconds, answeredBy: result.answeredBy, finish: result.stopReason, usd: result.usd, costSource: "claude-code", attempts: attempt, ...(continued ? { continued } : {}), ...(result.overhead.length ? { overhead: result.overhead } : {}), ...(docs ? { docs } : {}) };
      }
      if (result) failure = `claude answered with an error${result.apiStatus ? ` (${result.apiStatus})` : ""}: ${redact(result.text, secrets).slice(0, 300)}`;
      if (attempt < max && (!result || isRetryableCli(result))) {
        await sleep(backoffSeconds(attempt));
        continue;
      }
      break;
    }
    ledger.release(estimate);
    throw new Error(failure || "claude did not answer.");
  }

  /** Deletes every session this model kept. */
  endAll(): void {
    for (const chain of new Set(Object.values(this.sessions).map((e) => e.chain))) this.endChain(chain);
  }

  /** Deletes the transcripts of a finished chain: the sessions were kept only so its steps could resume them. */
  endChain(chain: string): void {
    for (const [key, entry] of Object.entries(this.sessions)) {
      if (entry.chain !== chain) continue;
      const file = transcriptPath(this.cwd, entry.id, this.options.configHome);
      try {
        if (existsSync(file)) unlinkSync(file);
        const folder = file.slice(0, -".jsonl".length);
        if (existsSync(folder) && readdirSync(folder).length === 0) rmdirSync(folder);
      } catch {
        // A transcript that cannot be deleted is left; it holds only this benchmark's own prompts.
      }
      delete this.sessions[key];
    }
    this.save();
  }
}
