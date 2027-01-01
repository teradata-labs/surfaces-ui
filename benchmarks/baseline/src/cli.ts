import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Ledger } from "./cost.ts";
import { ASSUMED, DOCS_ESTIMATE, estimate } from "./estimate.ts";
import type { TurnMode } from "./turns.ts";
import { compareSets, parseSets } from "./compare.ts";
import { loadSecrets, redact, scrubSecrets } from "./env.ts";
import { evalsOf } from "./evals.ts";
import { tablesOfSet } from "./tables.ts";
import { FakeModel } from "./fake.ts";
import { loadFixtures } from "./fixtures.ts";
import { Gateway, type Model, gatewayPrices } from "./gateway.ts";
import { JUDGE_MODEL } from "./judge.ts";
import type { LiveSchema } from "./prompts.ts";
import { liveTablesOf, pull, pullSynthetic, shapedKey } from "./pull.ts";
import { isViewSet, viewsCommand } from "./views.ts";
import { report } from "./report.ts";
import { assertReader, defaultReader, libraryReaderAvailable } from "./reader.ts";
import { Bench, DEFAULT_MODELS, type Options, plan } from "./runner.ts";
import { docsWireStage, runClaudeCodeProbe, wireStage } from "./ccprobe.ts";
import { FileModel } from "./filemodel.ts";
import { CLAUDE_CODE_MODELS, ClaudeCodeModel, routeOf, scratchDir, transcriptPath } from "./claudecode.ts";
import { Store, type RecordSide } from "./store.ts";
import { docsRecord } from "./docs.ts";
import { DOCS_NAMES, DOCS_TOOL_DEFINITION } from "./docsmcp.ts";
import { loadSkill, optionsRecord, skillRecord, skillSides } from "./skill.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const USAGE = `Usage: node src/cli.ts <command> [flags]

Commands
  views --set holdout|holdout2 [--apply] [--drop] [--verify]   make views in YOUR OWN database, one per DuckDB table of the set, each computed live by its query in tables.ts, so the live track can show the model the same tables (--live-tables shaped). Without --apply it prints the DDL and runs nothing. --apply creates a view only where nothing of that name exists, replaces only a view it made (its comment says so), and refuses on anything else; it then checks each view's row count and one sum against its query. --drop drops only views it made. --verify checks without changing anything
  pull [--synthetic] [--tables a,b] [--live-schema-only]   fetch each eval's rows from Teradata once (or write invented rows) into fixtures/; --live-schema-only writes only the live-query schema of the set's live evals (merged into live-schema.json), fetching no row
  probe                  one tiny call per model (and the judge) to check the route and the cost reporting; with --route claude-code, the leak check
  cleanup                delete the Claude Code sessions a --route claude-code run kept for extending a chain
  estimate               the calls a run would make and a pessimistic cost, without calling anything
  run                    the whole pipeline: generate, render, judge, report (--phase generate|render|judge|recover|recheck to do one; recover joins replies Claude Code continued past the output limit; recheck re-runs the stored probes through the current checks, no model call)
  report                 write the Markdown report from what is recorded
  compare --sets "name=folder@side; ..." [--out file]   several results side by side (overall, per eval, per check)

Flags (also as environment variables, in capitals with BENCH_)
  --models a,b           default ${DEFAULT_MODELS.join(",")}
  --sides surfaces,html,elements,live   default surfaces,html (elements: HTML with Surfaces UI components placed as custom elements; live: the Surfaces-only live-query track, evals 5 and 6)
  --evals e1,e2          default all six
  --runs 1-3             default 1-3
  --label name           a folder under results/ and .work/ (default "run"; "fake" with --fake)
  --retry                one retry per call when the first answer is broken (Surfaces: fails validation; HTML: script error, console error at load, or blank); BENCH_RETRY=1. --retry-reader library (the default where @surfaces-ui/agent has readMessages, else strict) reads Surfaces replies with the shipped forgiving reader and sends what the shipped repair loop sends; strict is this harness's first reader
  --skill path/to/SKILL.md   add a skill to the system message: after the shipped prompt (Surfaces), alone (HTML); its front matter is dropped and a one-shot note added; run and estimate; BENCH_SKILL
  --docs-tool            docs mode (--route claude-code, Surfaces side only): the model may call the library's component_docs tool (MCP server src/docsmcp.ts) and nothing else; the call runs with --restricted in place of --safe-mode; run, estimate and probe; BENCH_DOCS_TOOL=1
  --html-edits rewrite|patch   how the HTML side is asked to edit: the whole file again (default), or search and replace blocks applied to the file as an editor's tool would; BENCH_HTML_EDITS
  --skill-sides surfaces,html   the sides that get the skill (default both); BENCH_SKILL_SIDES
  --budget 5             hard ceiling in USD (BUDGET_USD); checked before every call
  --max-tokens 40000     reply limit (the run number is subtracted: 40000, 39999, 39998)
  --concurrency 2
  --turns build|both|chain   build only (a smoke test); build and the first edit (default); or the whole chain, build through edit5
  --route gateway|claude-code|files   files: each call's conversation is written to .work/<label>/files/<id>.prompt.md and the run stops that chain until <id>.reply.md is there (and <id>.usage.json with the measured output tokens); run it again to carry on. 
  --route gateway|claude-code   gateway (default): the LiteLLM gateway. claude-code: headless Claude Code (claude -p) on your own sign-in; models sonnet, haiku and opus-5-5; concurrency 1
  --set main|holdout|holdout2|holdout3|choice     the original six evals (default), the holdout six (h1 to h6, a bank), the second holdout six (g1 to g6, an engine-parts supply chain) or the third holdout three (k1 to k3: a review queue, a data health page and an analysis page with an assistant, over the same supply chain); each is a build and one edit; pull --set <name> fetches its tables
  --live-tables shaped|base   what the live track shows the model and the pages query: shaped (the default for --set holdout and holdout2) is views in the account's own database with the DuckDB tables' names and columns (make them with views --apply, read them with pull --live-schema-only); base is the real base tables; BENCH_LIVE_TABLES
  --fake                 a deterministic stand-in for the models and the judge: no gateway, no spend, no Teradata
  --synthetic            use invented fixtures in fixtures-synthetic/ (the default with --fake)
`;

function parseArgs(argv: string[]) {
  const flags: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) flags[k!] = v;
      else if (argv[i + 1] && !argv[i + 1]!.startsWith("--")) flags[k!] = argv[++i]!;
      else flags[k!] = "true";
    } else positional.push(a);
  }
  return { flags, positional };
}

const turnMode = (v: string | undefined): TurnMode => (v === "build" ? "build" : v === "chain" ? "chain" : "both");
const list = (v: string | undefined, fallback: string[]) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback);
function runs(v: string | undefined): number[] {
  const text = v ?? "1-3";
  const range = /^(\d+)-(\d+)$/.exec(text);
  if (range) return Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, i) => Number(range[1]) + i);
  return text.split(",").map(Number);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const env = (name: string) => flags[name.toLowerCase().replaceAll("_", "-")] ?? process.env[`BENCH_${name}`];
  const command = positional[0];
  if (!command || command === "help") return console.log(USAGE);
  const secrets = loadSecrets();
  const fake = flags.fake === "true" || process.env.BENCH_FAKE === "1";
  const synthetic = fake || flags.synthetic === "true";
  const evalSet = (flags.set ?? process.env.BENCH_SET) === "choice" ? ("choice" as const) : (flags.set ?? process.env.BENCH_SET) === "holdout3" ? ("holdout3" as const) : (flags.set ?? process.env.BENCH_SET) === "holdout2" ? ("holdout2" as const) : (flags.set ?? process.env.BENCH_SET) === "holdout" ? ("holdout" as const) : ("main" as const);
  const fixturesDir = path.join(root, synthetic ? "fixtures-synthetic" : "fixtures");
  const label = env("LABEL") ?? (fake ? "fake" : "run");
  const budget = Number(flags.budget ?? process.env.BUDGET_USD ?? 5);

  if (command === "compare") {
    // Side by side: --sets "HTML=<results folder>@html; Surfaces 0.1.0=<results folder>@surfaces; ..." (no model call, no fixtures)
    if (!flags.sets) throw new Error('compare needs --sets "name=folder[@side]; name=folder[@side]".');
    const text = compareSets(parseSets(flags.sets));
    if (flags.out) writeFileSync(flags.out, text);
    console.log(text);
    return;
  }

  if (command === "views") {
    const target = flags.set ?? process.env.BENCH_SET;
    if (!isViewSet(target)) throw new Error("views needs --set holdout or --set holdout2.");
    await viewsCommand(secrets, target, { apply: flags.apply === "true", drop: flags.drop === "true", verify: flags.verify === "true" });
    return;
  }

  if (command === "pull") {
    mkdirSync(fixturesDir, { recursive: true });
    if (flags.synthetic === "true") pullSynthetic(path.join(root, "fixtures-synthetic"));
    else {
      const liveSchemaOnly = flags["live-schema-only"] === "true";
      console.log(liveSchemaOnly ? "Reading the live schema (column names, types and row counts; no row is fetched) from Teradata, read only..." : "Pulling each table once from Teradata (read only; no names, contact details or free text)...");
      await pull(secrets, fixturesDir, console.log, evalSet, { ...(flags.tables ? { only: flags.tables.split(",").map((t) => t.trim()) } : {}), liveSchemaOnly });
    }
    return;
  }

  if (fake && !tablesOfSet(evalSet).every((t) => existsSync(path.join(fixturesDir, `${t.name}.json`)))) pullSynthetic(fixturesDir, () => undefined);
  const sides = list(flags.sides ?? process.env.BENCH_SIDES, ["surfaces", "html"]) as RecordSide[];
  const evals = list(flags.evals ?? process.env.BENCH_EVALS, evalsOf(evalSet).map((e) => e.id));
  if (evalSet !== "main" && turnMode(flags.turns ?? process.env.BENCH_TURNS) === "chain") throw new Error("The holdout sets are a build and one edit each: --turns chain is for the main set.");
  if (evals.some((id) => !evalsOf(evalSet).some((e) => e.id === id))) throw new Error(`Evals ${evals.join(", ")} are not all in the ${evalSet} set (${evalsOf(evalSet).map((e) => e.id).join(", ")}).`);
  const htmlEdits = flags["html-edits"] ?? process.env.BENCH_HTML_EDITS ?? "rewrite";
  if (htmlEdits !== "rewrite" && htmlEdits !== "patch") throw new Error(`--html-edits ${htmlEdits}: expected rewrite or patch.`);
  process.env.BENCH_HTML_EDITS = htmlEdits;
  const route = routeOf(flags.route ?? process.env.BENCH_ROUTE);
  const models = list(flags.models ?? process.env.BENCH_MODELS, route !== "gateway" ? CLAUDE_CODE_MODELS : DEFAULT_MODELS);
  if (route === "claude-code" && models.some((m) => !CLAUDE_CODE_MODELS.includes(m))) throw new Error(`The claude-code route runs ${CLAUDE_CODE_MODELS.join(", ")}; not ${models.filter((m) => !CLAUDE_CODE_MODELS.includes(m)).join(", ")}.`);
  const runList = runs(flags.runs ?? process.env.BENCH_RUNS);
  const skillFile = flags.skill ?? process.env.BENCH_SKILL;
  const skill = skillFile ? loadSkill(skillFile, skillSides(flags["skill-sides"] ?? process.env.BENCH_SKILL_SIDES)) : undefined;
  if (flags["elements-reference"]) process.env.BENCH_ELEMENTS_REFERENCE = flags["elements-reference"];
  const docsTool = flags["docs-tool"] === "true" || process.env.BENCH_DOCS_TOOL === "1";
  if (docsTool && route !== "claude-code" && command !== "estimate") throw new Error("--docs-tool runs on --route claude-code only: the gateway route has no tool loop, so the model could not call the docs tool.");
  const resultsDir = path.join(root, "results", label);
  const maxTokens = Number(flags["max-tokens"] ?? process.env.BENCH_MAX_TOKENS ?? 40000);

  if (command === "cleanup") {
    new ClaudeCodeModel({ ledger: new Ledger(undefined, 1), secrets, stateFile: path.join(root, ".work", label, "cc-sessions.json") }).endAll();
    console.log("Deleted the Claude Code sessions this label kept.");
    return;
  }

  if (command === "probe" && route === "claude-code") {
    if (fake) throw new Error("probe calls the real claude CLI; it has no fake mode.");
    if (flags["wire-only"] === "true") {
      // The free half: what the CLI would send, on a stand-in API. No model call, no plan usage.
      const { mkdtempSync } = await import("node:fs");
      const { tmpdir } = await import("node:os");
      const dir = mkdtempSync(path.join(tmpdir(), "bench-wire-"));
      const w = await wireStage(models, dir, secrets, console.log, skill);
      for (const c of w.wire.slice(0, 2)) for (const b of c.blocks) console.log(`  ${c.side.padEnd(9)} ${b.where.padEnd(14)} ${String(b.chars).padStart(6)} chars  ${b.kind.padEnd(24)} ${b.preview.slice(0, 50)}`);
      for (const c of w.wire) console.log(`  ${c.model} ${c.side}: system prompt arrived byte for byte: ${c.systemExact}`);
      for (const h of w.historyWire) console.log(`  history ${h.model}: roles ${h.roles.join(",")} verbatim ${h.verbatim} unexpected ${h.unexpected.length} transcript deleted ${h.transcriptDeleted}`);
      if (docsTool) {
        const d = await docsWireStage(models, dir, secrets, console.log, skill);
        for (const c of d) {
          console.log(`  docs mode ${c.model}: tools on the wire per run ${c.runs.map((r) => JSON.stringify(r.tools)).join(" ")}; exactly the library's tool in every run: ${c.toolExact}`);
          for (const x of c.differences) console.log(`    difference from the request without the tool: ${x}`);
          for (const x of c.unexpected) console.log(`    UNEXPECTED: ${x}`);
        }
        if (d.some((c) => !c.toolExact || c.unexpected.length)) throw new Error("Docs mode is not clean on the wire.");
      }
      return;
    }
    console.log(`Leak check of the claude-code route for ${models.join(", ")}. Real calls are tiny; the plan usage is added up at the end.`);
    const r = await runClaudeCodeProbe({ models, resultsDir, secrets, ...(docsTool ? { docs: true } : {}) });
    const pad = (v: unknown, n: number) => String(v).padEnd(n);
    console.log(`\n${pad("model", 20)}${pad("side", 16)}${pad("input tokens", 14)}${pad("gap (not ours)", 16)}${pad("wire unexpected", 17)}${pad("markers on wire", 17)}${pad("model repeat leaks", 20)}`);
    for (const x of r.real) {
      const w = r.wire.find((c) => c.model === x.model && c.side === (x.side === "surfaces-style" ? "surfaces" : "html"));
      const c = r.content.find((c) => c.model === x.model && c.side === x.side);
      console.log(`${pad(x.model, 20)}${pad(x.side, 16)}${pad(x.totalInput, 14)}${pad(x.gap, 16)}${pad(w?.unexpected.length ?? "?", 17)}${pad(w?.markerHits.length ?? "?", 17)}${pad(c?.refused ? "refused" : (c?.leaks.length ?? "?"), 20)}`);
    }
    for (const h of r.historyWire) console.log(`history on the wire ${h.model}: roles ${h.roles.join(", ")}; verbatim ${h.verbatim}; transcript deleted ${h.transcriptDeleted}`);
    for (const h of r.history) console.log(`history, asked of ${h.model}: saw first turn ${h.sawFirstTurn}, own reply ${h.sawOwnReply}, extra turns ${h.extraTurns.length}`);
    console.log(`\nPlan usage of the probe (API-equivalent, not a bill): $${r.planUsageUsd.toFixed(4)}. Scratch folder empty before and after: ${r.scratch.emptyBefore && r.scratch.emptyAfter}.`);
    console.log(r.clean ? "CLEAN: nothing of the user's setup reached the model." : `NOT CLEAN:\n  ${r.problems.join("\n  ")}`);
    console.log(`Full results: ${path.join(resultsDir, "probe-claude-code.json")}`);
    return;
  }

  if (command === "probe") {
    if (fake) throw new Error("probe calls the real gateway; it has no fake mode.");
    const ledger = new Ledger(path.join(resultsDir, "ledger.jsonl"), budget);
    const found = await gatewayPrices(secrets, [...models, JUDGE_MODEL]);
    console.log(`The gateway offers ${found.offered.length} models. Wanted and offered: ${[...models, JUDGE_MODEL].map((m) => `${m}${found.offered.includes(m) ? "" : " (NOT OFFERED)"}`).join(", ")}`);
    for (const [m, p] of Object.entries(found.prices)) console.log(`  gateway price ${m}: in ${p.input} out ${p.output} per million`);
    const gateway = new Gateway({ baseUrl: "", secrets, ledger, prices: found.prices, timeoutMs: 120_000, maxAttempts: 5 });
    for (const model of [...models, JUDGE_MODEL]) {
      try {
        const r = await gateway.call({ id: `probe-${model}`, kind: "probe", model, maxTokens: 64, messages: [{ role: "user", content: "Reply with the single word: ready" }] });
        console.log(`  ${model}: ok, answered by ${r.answeredBy}, ${r.usage.input} in / ${r.usage.output} out, ${r.seconds.toFixed(1)} s, cost ${r.usd === undefined ? "unknown" : `$${r.usd.toFixed(5)}`} (${r.costSource}), reply ${JSON.stringify(r.text.slice(0, 30))}`);
      } catch (error) {
        console.log(`  ${model}: FAILED ${redact(error instanceof Error ? error.message : String(error), secrets).slice(0, 300)}`);
      }
    }
    console.log(`Spent on the probe: $${ledger.spent.toFixed(4)}`);
    return;
  }

  const fixtures = loadFixtures(fixturesDir, tablesOfSet(evalSet).map((t) => t.name));
  const liveSchemaFile = path.join(fixturesDir, "live-schema.json");
  const liveSchema: LiveSchema | undefined = existsSync(liveSchemaFile) ? (JSON.parse(readFileSync(liveSchemaFile, "utf8")) as LiveSchema) : undefined;
  const liveTables = liveTablesOf(flags["live-tables"] ?? process.env.BENCH_LIVE_TABLES, evalSet);
  if (liveTables === "shaped" && sides.includes("live") && (evalSet === "holdout" || evalSet === "holdout2")) {
    const group = evalSet === "holdout" ? "bank" : "parts";
    const shaped = liveSchema?.[shapedKey(group)];
    if (!shaped?.length) throw new Error(`No shaped tables in ${liveSchemaFile} for the ${evalSet} set. Make the views and read them: node src/cli.ts views --set ${evalSet} --apply, then node src/cli.ts pull --set ${evalSet} --live-schema-only. Or run with --live-tables base.`);
    // The account's own database name is in the shaped names; it is treated as a secret from here on (redacted from errors, and scrubbed from what is stored).
    if (!fake) secrets.FIELD_DATABASE = shaped[0]!.qualified.split(".")[0]!;
  }

  if (command === "estimate") {
    // Prices: the file, then the gateway's /model/info when it answers. Output sizes are assumptions (src/estimate.ts).
    const found = await gatewayPrices(secrets, [...models, JUDGE_MODEL]).catch(() => ({ prices: {}, offered: [] as string[] }));
    const mode = turnMode(flags.turns ?? process.env.BENCH_TURNS);
    const e = estimate({ chains: plan({ models, sides, evals, runs: runList }), fixtures, ...(liveSchema ? { liveSchema } : {}), liveTables, turns: mode, maxTokens, prices: found.prices, ...(skill ? { skill } : {}), ...(docsTool ? { docs: DOCS_ESTIMATE } : {}) });
    console.log(`| model / side (turns: ${mode}) | calls | expected | of which chain steps 3 to 6 | ceiling at the token limit |`);
    console.log("| --- | --- | --- | --- | --- |");
    for (const [k, r] of Object.entries(e.rows)) console.log(`| ${k} | ${r.calls} | $${r.expected.toFixed(2)} | ${r.chainExtraCalls} calls, $${r.chainExtra.toFixed(2)} | $${r.ceiling.toFixed(2)} |`);
    console.log(`| judge (${JUDGE_MODEL}) | ${e.judgePages} | $${e.judge.toFixed(2)} | | |`);
    console.log(`Generation $${e.generation.toFixed(2)} + judge $${e.judge.toFixed(2)} = about $${(e.generation + e.judge).toFixed(2)}. Assumed output tokens (assumptions until a real run has measured them): ${JSON.stringify(ASSUMED)}. Unpriced models count at $10/$40 per million.`);
    return;
  }

  const ledger = new Ledger(path.join(resultsDir, "ledger.jsonl"), budget);
  const store = new Store(path.join(resultsDir, "calls.json"), (text) => scrubSecrets(text, secrets));
  let model: Model;
  let judger: Model | undefined;
  if (fake) model = new FakeModel(ledger);
  else if (route === "files") model = new FileModel(path.join(root, ".work", label, "files"));
  else if (route === "claude-code") {
    model = new ClaudeCodeModel({ ledger, secrets, stateFile: path.join(root, ".work", label, "cc-sessions.json"), ...(docsTool ? { docsTool: true } : {}) });
    // The judge is on the gateway, not on this route: when the gateway is down the judge phase skips and leaves pages unjudged.
    judger = new Gateway({ baseUrl: "", secrets, ledger, timeoutMs: 120_000, maxAttempts: 2 });
  } else {
    const found = await gatewayPrices(secrets, [...models, JUDGE_MODEL]).catch(() => ({ prices: {}, offered: [] as string[] }));
    model = new Gateway({ baseUrl: "", secrets, ledger, prices: found.prices });
  }
  const options: Options = {
    label,
    models,
    sides,
    evals,
    runs: runList,
    maxTokens,
    concurrency: Number(flags.concurrency ?? process.env.BENCH_CONCURRENCY ?? (route === "claude-code" ? 1 : 2)),
    workRoot: path.join(root, ".work"),
    fixtures,
    ...(liveSchema ? { liveSchema } : {}),
    liveTables,
    secrets,
    fake,
    viewerPort: Number(process.env.BENCH_VIEWER_PORT ?? 5231),
    dataPort: Number(process.env.BENCH_DATA_PORT ?? 5232),
    judgeModel: JUDGE_MODEL,
    turns: turnMode(flags.turns ?? process.env.BENCH_TURNS),
    retry: flags.retry === "true" || process.env.BENCH_RETRY === "1",
    ...(skill ? { skill } : {}),
    ...(docsTool ? { docsTool: true } : {}),
  };
  const readerAsked = flags["retry-reader"] ?? process.env.BENCH_READER;
  if (readerAsked !== undefined && readerAsked !== "library" && readerAsked !== "strict") throw new Error(`--retry-reader ${readerAsked}: expected library or strict.`);
  // An explicit library reader on a checkout without it fails here, before any call; with none asked for, the checkout decides.
  if (readerAsked) assertReader(readerAsked);
  options.reader = readerAsked ?? defaultReader();
  if (command === "run" && sides.includes("surfaces")) console.log(`Surfaces reader: ${options.reader}${readerAsked ? " (asked for)" : libraryReaderAvailable ? " (default: the library has readMessages)" : " (default: this checkout's @surfaces-ui/agent has no readMessages)"}.`);
  const bench = new Bench(options, model, ledger, store, console.log, judger);
  if (command === "run" && !fake) {
    // The prompt this run sends, and the Surfaces UI it was made for, written beside the results.
    mkdirSync(resultsDir, { recursive: true });
    const { shippedPromptRecord, elementsGuideRecord } = await import("./prompts.ts");
    const { execFileSync } = await import("node:child_process");
    const git = (...a: string[]) => { try { return execFileSync("git", ["-C", path.resolve(root, "../.."), ...a], { encoding: "utf8" }).trim(); } catch { return ""; } };
    writeFileSync(path.join(resultsDir, "surfaces-ui.json"), `${JSON.stringify({ at: new Date().toISOString(), head: git("rev-parse", "--short", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), uncommittedFiles: git("status", "--short").split("\n").filter((l) => l && !/benchmarks\//.test(l)).length, specVersion: JSON.parse(readFileSync(path.resolve(root, "../../packages/spec/package.json"), "utf8")).version, prompts: shippedPromptRecord(), ...(sides.includes("elements") ? { elementsGuide: elementsGuideRecord() } : {}), skill: skillRecord(skill), htmlEdits, docsTool: docsRecord(docsTool, DOCS_TOOL_DEFINITION, DOCS_NAMES), ...optionsRecord(options, route, evalSet) }, null, 1)}\n`);
  }

  if (command === "run" || command === "report") {
    const phase = flags.phase ?? "all";
    if (command === "run") {
      if (phase === "recover") {
        // Joins replies Claude Code continued past the output limit, from the session transcripts; then draw them with --phase render and --phase recheck.
        const state = path.join(root, ".work", label, "cc-sessions.json");
        const sessions = existsSync(state) ? (JSON.parse(readFileSync(state, "utf8")) as Record<string, { id: string; chain: string }>) : {};
        const home = process.env.CLAUDE_CONFIG_DIR ?? path.join((await import("node:os")).homedir(), ".claude");
        const fixed = bench.recover((chain) => {
          const id = Object.values(sessions).find((s) => s.chain === chain)?.id;
          const file = id ? transcriptPath(realpathSync(scratchDir()), id, home) : "";
          return file && existsSync(file) ? readFileSync(file, "utf8") : undefined;
        });
        console.log(`${fixed.length} replies joined: ${fixed.join(", ")}`);
      }
      if (phase === "recheck") {
        // No model call and no drawing: the stored probes are checked again with the checks as they are now.
        const changed = bench.recheck();
        console.log(`${changed.length} pages changed:\n${changed.map((c) => `  ${c.id}: ${c.changes.join("; ")}`).join("\n")}`);
      }
      if (phase === "all" || phase === "generate") await bench.generate();
      if ((phase === "all" || phase === "render") && !bench.stop) await bench.render();
      if ((phase === "all" || phase === "judge") && !bench.stop) await bench.judge();
    }
    const text = report(store.calls, { label, spent: ledger.spent, judgeModel: JUDGE_MODEL });
    mkdirSync(resultsDir, { recursive: true });
    writeFileSync(path.join(resultsDir, "report.md"), text);
    console.log(`\nReport: ${path.join(resultsDir, "report.md")}\nSpent so far under this label: $${ledger.spent.toFixed(2)} of $${ledger.ceiling.toFixed(2)}.${bench.stop ? `\nStopped early: ${bench.stop}` : ""}`);
    return;
  }
  console.log(USAGE);
}

// Every write is synchronous and done by now. A browser or server a phase left open must not keep a finished run alive:
// a run that did not exit was once mistaken for one still working.
main().then(() => process.exit(0)).catch((error) => {
  const secrets = loadSecrets();
  console.error(redact(error instanceof Error ? (error.stack ?? error.message) : String(error), secrets));
  process.exit(1);
});
