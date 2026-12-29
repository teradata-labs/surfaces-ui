import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyBlock, scanMarkers } from "./ccprobe.ts";
import { CLAUDE_CODE_MODELS, ClaudeCodeModel, type RunArgs, type Runner, buildArgs, buildEnv, isRetryableCli, joinContinuation, parseResult, routeOf, scratchDir, splitMessages, transcriptPath } from "./claudecode.ts";
import { BudgetStop, Ledger } from "./cost.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { FakeModel } from "./fake.ts";
import { Bench, DEFAULT_MODELS, type Options } from "./runner.ts";
import { Store } from "./store.ts";
import { wireServer } from "./wire.ts";

/** A real result of `claude -p --output-format json` for the tiny "ready" call, ids replaced. */
const recorded = readFileSync(new URL("./fixtures/claude-result.json", import.meta.url), "utf8");

describe("arguments", () => {
  const args = buildArgs({ model: "claude-sonnet-5-5", systemPrompt: "THE SHIPPED PROMPT" });
  const flagValue = (flag: string) => args[args.indexOf(flag) + 1];

  it("run print mode with JSON out on the asked model", () => {
    expect(args[0]).toBe("-p");
    expect(flagValue("--output-format")).toBe("json");
    expect(flagValue("--model")).toBe("claude-sonnet-5-5");
  });
  it("replace the system prompt, and carry the empty one for the side that has none", () => {
    expect(flagValue("--system-prompt")).toBe("THE SHIPPED PROMPT");
    expect(args).not.toContain("--append-system-prompt");
    const empty = buildArgs({ model: "claude-haiku-5-5", systemPrompt: "" });
    expect(empty[empty.indexOf("--system-prompt") + 1]).toBe("");
  });
  it("have no tools, no MCP servers, no skills, plugins, hooks or user settings", () => {
    expect(flagValue("--tools")).toBe("");
    expect(args).toContain("--strict-mcp-config");
    expect(JSON.parse(flagValue("--mcp-config")!)).toEqual({ mcpServers: {} });
    expect(args).toContain("--safe-mode");
    expect(flagValue("--setting-sources")).toBe("");
  });
  it("never skip permissions, never use --bare, never change the config folder", () => {
    for (const bad of ["--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--bare", "--permission-mode", "--settings", "--plugin-dir"]) expect(args).not.toContain(bad);
  });
  it("save nothing, or keep one named session so a later step can resume it", () => {
    expect(args).toContain("--no-session-persistence");
    const first = buildArgs({ model: "m", systemPrompt: "s", session: { id: "abc", resume: false } });
    expect(first).not.toContain("--no-session-persistence");
    expect(first.slice(first.indexOf("--session-id"), first.indexOf("--session-id") + 2)).toEqual(["--session-id", "abc"]);
    expect(buildArgs({ model: "m", systemPrompt: "s", session: { id: "abc", resume: true } })).toContain("--resume");
  });
  it("keep the prompt itself off the command line", () => {
    expect(args.join(" ")).not.toContain("Reply with");
  });
});

describe("matching a plain API request", () => {
  it("names each model's API-default effort, since Claude Code would send medium for all", () => {
    const effort = (model: string) => { const a = buildArgs({ model, systemPrompt: "s" }); const i = a.indexOf("--effort"); return i < 0 ? undefined : a[i + 1]; };
    expect(effort("claude-sonnet-5-5")).toBe("high");
    expect(effort("claude-haiku-5-5")).toBe("medium");
    expect(effort("claude-opus-5-5")).toBe("medium");
    expect(effort("some-other-model")).toBeUndefined();
  });
});

describe("environment", () => {
  it("drops Claude Code's and Anthropic's own variables, keeps the rest, sets the output limit and hides the environment block", () => {
    const env = buildEnv({ PATH: "/bin", HOME: "/h", CLAUDECODE: "1", CLAUDE_CODE_SIMPLE: "1", CLAUDE_CONFIG_DIR: "/x", ANTHROPIC_BASE_URL: "http://proxy", ANTHROPIC_API_KEY: "k", MCP_SERVER_CONNECTION_BATCH_SIZE: "3" }, 39998);
    expect(env.PATH).toBe("/bin");
    expect(env.HOME).toBe("/h");
    for (const k of ["CLAUDECODE", "CLAUDE_CODE_SIMPLE", "CLAUDE_CONFIG_DIR", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "MCP_SERVER_CONNECTION_BATCH_SIZE"]) expect(env[k], k).toBeUndefined();
    expect(env.CLAUDE_CODE_MAX_OUTPUT_TOKENS).toBe("39998");
    expect(env.CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO).toBe("1");
    expect(env.CLAUDE_CODE_PROMPT_CACHE_TTL).toBe("5m");
  });
  it("runs in an empty scratch folder outside any repo", () => {
    expect(scratchDir("/private/tmp")).toBe("/private/tmp/baseline-claude-code-scratch");
    expect(scratchDir()).not.toContain("/repos/");
  });
});

describe("the recorded result", () => {
  it("is read for text, tokens, cost and duration", () => {
    const r = parseResult(recorded, "claude-haiku-5-5");
    expect(r.text).toBe("ready");
    expect(r.isError).toBe(false);
    expect(r.usage.input).toBe(268);
    expect(r.usage.output).toBe(4);
    expect(r.usd).toBeGreaterThan(0);
    expect(r.durationMs).toBe(914);
    expect(r.answeredBy).toBe("claude-haiku-5-5");
    expect(r.overhead).toEqual([]);
    expect(r.stopReason).toBe("end_turn");
  });
  it("flags usage by another model as overhead, apart from the eval", () => {
    const json = JSON.parse(recorded);
    json.modelUsage["claude-haiku-4-5"] = { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 };
    const r = parseResult(JSON.stringify(json), "claude-haiku-5-5");
    expect(r.overhead).toEqual([{ model: "claude-haiku-4-5", usd: 0.002, tokens: 120 }]);
  });
  it("knows an error, and which errors are worth another try", () => {
    const err = parseResult(JSON.stringify({ ...JSON.parse(recorded), is_error: true, api_error_status: 429, result: "rate limit" }), "claude-haiku-5-5");
    expect(err.isError).toBe(true);
    expect(isRetryableCli(err)).toBe(true);
    expect(isRetryableCli({ isError: true, apiStatus: 400, text: "bad request" })).toBe(false);
    expect(isRetryableCli({ isError: true, apiStatus: null, text: "Overloaded, try again" })).toBe(true);
    expect(isRetryableCli({ isError: false, apiStatus: null, text: "" })).toBe(false);
  });
  it("splits a conversation into its system prompt and turns", () => {
    const s = splitMessages([{ role: "system", content: "S" }, { role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: [{ type: "text", text: "c" }] }]);
    expect(s.system).toBe("S");
    expect(s.turns.map((t) => `${t.role}:${t.text}`)).toEqual(["user:a", "assistant:b", "user:c"]);
    expect(splitMessages([{ role: "user", content: "x" }]).system).toBeUndefined();
  });
});

function harness(over: { runner?: Runner; ceiling?: number; configHome?: string; dir?: string } = {}) {
  const dir = over.dir ?? mkdtempSync(path.join(tmpdir(), "cc-"));
  const calls: RunArgs[] = [];
  const replies: string[] = [];
  const base: Runner = async (run) => {
    calls.push(run);
    const text = replies.shift() ?? "reply";
    return { stdout: JSON.stringify({ ...JSON.parse(recorded), result: text }), stderr: "", code: 0 };
  };
  const ledger = new Ledger(undefined, over.ceiling ?? 100);
  const model = new ClaudeCodeModel({ ledger, secrets: {}, stateFile: path.join(dir, "sessions.json"), cwd: path.join(dir, "scratch"), runner: over.runner ?? base, sleep: async () => undefined, configHome: over.configHome ?? path.join(dir, "claude-home"), maxAttempts: 3 });
  return { model, calls, replies, ledger, dir };
}
const req = (id: string, messages: ModelRequest["messages"], kind: ModelRequest["kind"] = "build", model = "claude-sonnet-5-5"): ModelRequest => ({ id, kind, model, messages, maxTokens: 39998, meta: { chain: "c1" } });

describe("ClaudeCodeModel", () => {
  it("answers as the same Model, with cost from the result labelled claude-code and the ledger kept on it", async () => {
    const { model, ledger, calls } = harness();
    const r: ModelReply = await model.call(req("a", [{ role: "system", content: "SYS" }, { role: "user", content: "hello" }], "judge"));
    expect(r.text).toBe("reply");
    expect(r.costSource).toBe("claude-code");
    expect(r.usd).toBeCloseTo(JSON.parse(recorded).total_cost_usd, 10);
    expect(r.usage).toEqual({ input: 268, output: 4, cacheRead: 0, cacheWrite: 0 });
    expect(r.seconds).toBeCloseTo(0.914);
    expect(ledger.spent).toBeCloseTo(r.usd!, 10);
    expect(calls[0]!.stdin).toBe("hello");
    expect(calls[0]!.args).toContain("--no-session-persistence");
    expect(calls[0]!.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS).toBe("39998");
  });
  it("runs in the scratch folder, which stays empty, with the system prompt replaced (or empty)", async () => {
    const { model, calls, dir } = harness();
    await model.call(req("a", [{ role: "user", content: "hello" }], "probe"));
    await model.call(req("b", [{ role: "system", content: "SHIPPED" }, { role: "user", content: "hello" }], "probe"));
    expect(calls[0]!.cwd).toBe(realpathSync(path.join(dir, "scratch")));
    expect(readdirSync(calls[0]!.cwd)).toEqual([]);
    const sys = (c: RunArgs) => c.args[c.args.indexOf("--system-prompt") + 1];
    expect(sys(calls[0]!)).toBe("");
    expect(sys(calls[1]!)).toBe("SHIPPED");
  });
  it("stops at the budget before calling", async () => {
    const { model, calls } = harness({ ceiling: 0.0001 });
    await expect(model.call(req("a", [{ role: "user", content: "x".repeat(3000) }]))).rejects.toBeInstanceOf(BudgetStop);
    expect(calls).toHaveLength(0);
  });
  it("retries a rate limit with backoff and gives up on a real error, with nothing secret in the message", async () => {
    let n = 0;
    const rate = JSON.stringify({ ...JSON.parse(recorded), is_error: true, api_error_status: 429, result: "rate limited" });
    const ok = recorded;
    const sleeps: number[] = [];
    const { model } = harness({ runner: async () => ({ stdout: ++n < 3 ? rate : ok, stderr: "", code: 0 }) });
    const m2 = new ClaudeCodeModel({ ledger: new Ledger(undefined, 10), secrets: {}, stateFile: path.join(mkdtempSync(path.join(tmpdir(), "cc-")), "s.json"), runner: async () => ({ stdout: ++n < 6 ? rate : ok, stderr: "", code: 0 }), sleep: async (s) => void sleeps.push(s), maxAttempts: 4 });
    n = 3;
    const r = await m2.call(req("a", [{ role: "user", content: "x" }], "probe"));
    expect(r.attempts).toBe(3);
    expect(sleeps).toHaveLength(2);
    void model;
    const bad = JSON.stringify({ ...JSON.parse(recorded), is_error: true, api_error_status: 400, result: "flagged by safeguards with key sk-ant-abcdefghijklmnop" });
    const m3 = new ClaudeCodeModel({ ledger: new Ledger(undefined, 10), secrets: {}, stateFile: path.join(mkdtempSync(path.join(tmpdir(), "cc-")), "s.json"), runner: async () => ({ stdout: bad, stderr: "", code: 0 }), sleep: async () => undefined });
    const error = (await m3.call(req("a", [{ role: "user", content: "x" }], "probe")).catch((e) => e)) as Error;
    expect(error.message).toContain("400");
    expect(error.message).not.toContain("sk-ant-abcdefghijklmnop");
  });

  describe("a conversation", () => {
    const sys = { role: "system" as const, content: "SYS" };
    const u = (t: string) => ({ role: "user" as const, content: t });
    const a = (t: string) => ({ role: "assistant" as const, content: t });

    it("is one session: the first call makes it, each later call resumes it, with only the new message on stdin", async () => {
      const { model, calls, replies } = harness();
      replies.push("R0", "R1", "R2");
      const r0 = await model.call(req("b", [sys, u("U0")], "build"));
      const r1 = await model.call(req("e1", [sys, u("U0"), a(r0.text), u("U1")], "edit"));
      const r2 = await model.call(req("e2", [sys, u("U0"), a(r0.text), u("U1"), a(r1.text), u("U2")], "edit"));
      const flag = (c: RunArgs, f: string) => c.args[c.args.indexOf(f) + 1];
      const id = flag(calls[0]!, "--session-id");
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(calls[1]!.args).not.toContain("--session-id");
      expect(flag(calls[1]!, "--resume")).toBe(id);
      expect(flag(calls[2]!, "--resume")).toBe(id);
      expect(calls.map((c) => c.stdin)).toEqual(["U0", "U1", "U2"]);
      expect([r0.text, r1.text, r2.text]).toEqual(["R0", "R1", "R2"]);
    });
    it("refuses a conversation whose earlier steps are not a session, rather than showing the model something else", async () => {
      const { model, calls } = harness();
      const error = (await model.call(req("e1", [sys, u("U0"), a("a reply nobody made"), u("U1")], "edit")).catch((e) => e)) as Error;
      expect(error.message).toMatch(/not on disk as a Claude Code session/);
      expect(calls).toHaveLength(0);
    });
    it("refuses a history where the reply was changed from what the model wrote", async () => {
      const { model, replies } = harness();
      replies.push("written");
      await model.call(req("b", [sys, u("U0")], "build"));
      await expect(model.call(req("e1", [sys, u("U0"), a("written, trimmed"), u("U1")], "edit"))).rejects.toThrow(/not on disk/);
    });
    it("goes on after a stop: a new process finds the session through the file", async () => {
      const first = harness();
      first.replies.push("R0");
      await first.model.call(req("b", [sys, u("U0")], "build"));
      const again = new ClaudeCodeModel({ ledger: new Ledger(undefined, 10), secrets: {}, stateFile: path.join(first.dir, "sessions.json"), cwd: path.join(first.dir, "scratch"), runner: async (run) => ((first.calls.push(run), { stdout: recorded, stderr: "", code: 0 })), sleep: async () => undefined });
      await again.call(req("e1", [sys, u("U0"), a("R0"), u("U1")], "edit"));
      expect(first.calls.at(-1)!.args).toContain("--resume");
    });
    it("does not mix two models' or two chains' sessions", async () => {
      const { model, replies } = harness();
      replies.push("R0");
      await model.call(req("b", [sys, u("U0")], "build", "claude-sonnet-5-5"));
      await expect(model.call(req("e1", [sys, u("U0"), a("R0"), u("U1")], "edit", "claude-haiku-5-5"))).rejects.toThrow(/not on disk/);
    });
    it("deletes a finished chain's transcripts and forgets its sessions", async () => {
      const home = mkdtempSync(path.join(tmpdir(), "cc-home-"));
      const { model, calls, replies, dir } = harness({ configHome: home });
      replies.push("R0");
      await model.call(req("b", [sys, u("U0")], "build"));
      const id = calls[0]!.args[calls[0]!.args.indexOf("--session-id") + 1]!;
      const file = transcriptPath(realpathSync(path.join(dir, "scratch")), id, home);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, "{}\n");
      model.endChain("c1");
      expect(existsSync(file)).toBe(false);
      expect(JSON.parse(readFileSync(path.join(dir, "sessions.json"), "utf8"))).toEqual({});
      await expect(model.call(req("e1", [sys, u("U0"), a("R0"), u("U1")], "edit"))).rejects.toThrow(/not on disk/);
    });
  });
});

describe("the scratch folder behind a symlink (macOS /var is /private/var)", () => {
  it("runs in, and looks for transcripts under, the real path", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "cc-link-"));
    const real = path.join(base, "real");
    mkdirSync(real);
    const link = path.join(base, "link");
    symlinkSync(real, link);
    const calls: RunArgs[] = [];
    const home = path.join(base, "home");
    const model = new ClaudeCodeModel({ ledger: new Ledger(undefined, 10), secrets: {}, stateFile: path.join(base, "s.json"), cwd: link, configHome: home, runner: async (run) => (calls.push(run), { stdout: recorded, stderr: "", code: 0 }) });
    await model.call(req("b", [{ role: "user", content: "U0" }], "build"));
    const cwd = calls[0]!.cwd;
    expect(cwd).toBe(realpathSync(real));
    expect(path.basename(cwd)).toBe("real");
    const id = calls[0]!.args[calls[0]!.args.indexOf("--session-id") + 1]!;
    const file = transcriptPath(cwd, id, home);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "{}\n");
    model.endChain("c1");
    expect(existsSync(file)).toBe(false);
  });
});

describe("the route", () => {
  it("is the gateway unless claude-code is asked for", () => {
    expect(routeOf(undefined)).toBe("gateway");
    expect(routeOf("gateway")).toBe("gateway");
    expect(routeOf("claude-code")).toBe("claude-code");
    expect(routeOf("nonsense")).toBe("gateway");
  });
  it("runs Sonnet, Haiku and Opus 5.5, where the gateway has gpt-6-luna", () => {
    expect(CLAUDE_CODE_MODELS).toEqual(["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"]);
    expect(DEFAULT_MODELS).toContain("gpt-6-luna");
    expect(CLAUDE_CODE_MODELS).not.toContain("gpt-6-luna");
  });
  it("prices Opus 5.5 from the file, with where it came from", async () => {
    const { priceOf } = await import("./cost.ts");
    expect(priceOf("claude-opus-5-5")).toMatchObject({ input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 });
    const prices = JSON.parse(readFileSync(new URL("./prices.json", import.meta.url), "utf8"));
    expect(prices["claude-opus-5-5"].source).toMatch(/claude-api skill/);
    expect(prices["claude-opus-5-5"].confirmed).toBe(true);
  });
});

describe("judging when the judge cannot be reached", () => {
  it("skips the phase, says why, leaves every page unjudged and uses no other model", async () => {
    const fixtures = syntheticFixtures();
    const dir = mkdtempSync(path.join(tmpdir(), "judge-"));
    const store = new Store(path.join(dir, "calls.json"));
    for (const turn of ["build", "edit"] as const) store.put({ id: `html-m-e1-${turn}-r1`, side: "html", model: "claude-sonnet-5-5", eval: "e1", turn, run: 1, maxTokens: 1, status: "ok", at: "", render: { rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: [], overflowX: false, height: 1, probe: null } });
    const asked: string[] = [];
    const down: Model = {
      async call(r) {
        asked.push(r.model);
        throw new Error("The gateway answered 500: invalid_grant");
      },
    };
    const never: Model = { call: async () => Promise.reject(new Error("the generating model must not judge")) };
    const lines: string[] = [];
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 1, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: false, viewerPort: 1, dataPort: 2, judgeModel: "gemini-2.5-pro", turns: "both" };
    const bench = new Bench(options, never, new Ledger(undefined, 10), store, (l) => lines.push(l), down);
    await bench.judge();
    expect(asked).toEqual(["gemini-2.5-pro"]); // one try, then the phase stops
    expect(bench.judgeSkipped).toMatch(/invalid_grant/);
    expect(store.calls.every((c) => !c.judge)).toBe(true);
    expect(lines.join("\n")).toMatch(/Judge skipped.*unjudged.*No other model is used as the judge/);
  });
});

describe("the leak check's own logic", () => {
  const ours = { system: "OUR SYSTEM", messages: ["hi"] };
  it("tells our blocks and Claude Code's known framing from anything else", () => {
    expect(classifyBlock("system[0]", "x-anthropic-billing-header: cc_version=1;", ours)).toBe("billing-header");
    expect(classifyBlock("system[1]", "You are a Claude agent, built on Anthropic's Claude Agent SDK.", ours)).toBe("sdk-identity");
    expect(classifyBlock("system[2]", "OUR SYSTEM", ours)).toBe("our-system-prompt");
    expect(classifyBlock("user[0].1", "hi", ours)).toBe("our-message");
    expect(classifyBlock("system[1].0", "Today's date is 2026-12-19.", ours)).toBe("date");
    expect(classifyBlock("user[0].0", "<system-reminder>\nAs you answer the user's questions, you can use the following context:\n# userEmail\nThe user's email address is x@y.z.\n</system-reminder>\n", ours)).toBe("account-email-reminder");
    expect(classifyBlock("user[0].0", "<system-reminder>\n# claudeMd\nUse Surfaces UI for dashboards\n</system-reminder>", ours)).toBe("UNEXPECTED");
    expect(classifyBlock("system[3]", "# Environment\n - Primary working directory", ours)).toBe("UNEXPECTED");
  });
  it("finds the markers of the user's setup", () => {
    expect(scanMarkers("see CLAUDE.md and use artifact-pages; Personal instructions").sort()).toEqual(["CLAUDE.md", "Personal instructions", "artifact-pages"]);
    expect(scanMarkers("a plain sentence about a bakery")).toEqual([]);
  });
});

describe("the stand-in API", () => {
  it("records what the CLI sends and answers as a stream", async () => {
    const server = await wireServer(() => "hello");
    try {
      const res = await fetch(`${server.url}/v1/messages?beta=true`, { method: "POST", body: JSON.stringify({ model: "m", system: [{ type: "text", text: "S" }], messages: [{ role: "user", content: "u" }], stream: true }) });
      const text = await res.text();
      expect(text).toContain("event: message_start");
      expect(text).toContain('"text":"hello"');
      expect(server.messages()).toHaveLength(1);
      expect(server.messages()[0]!.system[0]!.text).toBe("S");
    } finally {
      await server.close();
    }
  });
});

describe("ending chains", () => {
  it("drops a chain's sessions only once it has made every step, so a shorter run can still be extended", async () => {
    const fixtures = syntheticFixtures();
    const ended: string[] = [];
    const run = async (turns: "both" | "chain") => {
      const dir = mkdtempSync(path.join(tmpdir(), "end-"));
      const ledger = new Ledger(undefined, 1000);
      const fake = new FakeModel(ledger);
      const model: Model = { call: (r) => fake.call(r), endChain: (c) => void ended.push(c) };
      const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 1000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "x", turns };
      await new Bench(options, model, ledger, new Store(path.join(dir, "c.json")), () => undefined).generate();
    };
    await run("both");
    expect(ended).toEqual([]);
    await run("chain");
    expect(ended).toEqual(["html-claude-sonnet-5-5-e1-r1"]);
  });
});

describe("a reply that reached the output limit", () => {
  const row = (o: object) => JSON.stringify(o);
  const user = (t: string, meta = false) => row({ type: "user", ...(meta ? { isMeta: true } : {}), message: { role: "user", content: t } });
  const asst = (id: string, blocks: object[]) => row({ type: "assistant", message: { id, content: blocks } });
  const transcript = [
    user("Build it"),
    asst("m1", [{ type: "thinking", thinking: "" }]),
    asst("m1", [{ type: "text", text: "```html\n<!doctype html><p>first half, cut mid wo" }]),
    user("Output token limit hit. Resume directly", true),
    asst("m2", [{ type: "thinking", thinking: "" }]),
    asst("m2", [{ type: "text", text: "```html\nrd and the rest</p></html>\n```" }]),
    user("Add a tab"),
    asst("m3", [{ type: "text", text: "```html\n<!doctype html>second turn\n```" }]),
  ].join("\n");

  it("joins the pieces of a turn from the transcript, dropping the fence the model re-opened", () => {
    const first = joinContinuation(transcript, 0)!;
    expect(first.pieces).toBe(2);
    expect(first.text).toBe("```html\n<!doctype html><p>first half, cut mid word and the rest</p></html>\n```");
    expect(joinContinuation(transcript)!.text).toBe("```html\n<!doctype html>second turn\n```");
    expect(joinContinuation(transcript, 1)!.pieces).toBe(1);
    expect(joinContinuation("", 0)).toBeUndefined();
  });

  it("counts a thinking-only piece that ended on max_tokens as a continued piece", () => {
    const row = (o: object) => JSON.stringify(o);
    const jsonl = [
      row({ type: "user", message: { role: "user", content: "Build it" } }),
      row({ type: "assistant", message: { id: "m1", stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "" }] } }),
      row({ type: "user", message: { role: "user", content: "continue" }, isMeta: true }),
      row({ type: "assistant", message: { id: "m2", stop_reason: "end_turn", content: [{ type: "text", text: "```html\n<p>x</p>\n```" }] } }),
    ].join("\n");
    const joined = joinContinuation(jsonl, 0);
    expect(joined?.pieces).toBe(2);
    expect(joined?.text).toBe("```html\n<p>x</p>\n```");
  });

  it("is joined by the model when the result's tokens are over the limit, and flagged", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "cc-cont-"));
    const dir = mkdtempSync(path.join(tmpdir(), "cc-cont-w-"));
    const calls: RunArgs[] = [];
    const model = new ClaudeCodeModel({
      ledger: new Ledger(undefined, 100),
      secrets: {},
      stateFile: path.join(dir, "s.json"),
      cwd: path.join(dir, "scratch"),
      configHome: home,
      runner: async (run) => {
        calls.push(run);
        const id = run.args[run.args.indexOf("--session-id") + 1]!;
        const file = transcriptPath(run.cwd, id, home);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, transcript.split("\n").slice(0, 6).join("\n"));
        const json = JSON.parse(recorded);
        return { stdout: JSON.stringify({ ...json, result: "```html\nrd and the rest</p></html>\n```", usage: { ...json.usage, output_tokens: 700 } }), stderr: "", code: 0 };
      },
    });
    const r = await model.call({ ...req("b", [{ role: "user", content: "Build it" }], "build"), maxTokens: 500 });
    expect(r.text).toBe("```html\n<!doctype html><p>first half, cut mid word and the rest</p></html>\n```");
    expect(r.continued).toBe(1);
    expect(r.usage.output).toBe(700);
  });

  it("refuses a reply it cannot make whole, rather than score half a page", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-cont-"));
    const model = new ClaudeCodeModel({ ledger: new Ledger(undefined, 100), secrets: {}, stateFile: path.join(dir, "s.json"), cwd: path.join(dir, "scratch"), configHome: path.join(dir, "none"), runner: async () => ({ stdout: JSON.stringify({ ...JSON.parse(recorded), usage: { ...JSON.parse(recorded).usage, output_tokens: 700 } }), stderr: "", code: 0 }) });
    await expect(model.call({ ...req("b", [{ role: "user", content: "Build it" }], "build"), maxTokens: 500 })).rejects.toThrow(/not whole/);
  });
});
