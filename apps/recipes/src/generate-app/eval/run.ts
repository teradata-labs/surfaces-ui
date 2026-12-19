import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDataSource } from "@surfaces-ui/client-connect";
import type { AppDocument } from "@surfaces-ui/spec";
import { type Brief, SOURCE_ID, briefs } from "./briefs.js";
import { type RunRecord, generate } from "./generate.js";
import { type RenderRecord, launch, renderApp, startViewer } from "./render.js";
import { summarise } from "./report.js";

export interface EvalResults {
  label: string;
  /** When the first run of this label started, ISO 8601. */
  started: string;
  /** The data source the models built on; left out by passes before it was recorded, which were all "retail". */
  source?: string;
  runs: RunRecord[];
  renders: RenderRecord[];
  /** Runs that were asked for and not made because the budget was spent. */
  notRun: string[];
}

export interface EvalOptions {
  label: string;
  models: string[];
  briefs: string[];
  runs: number;
  /** USD. No new run starts once this much has been spent under this label. */
  budget: number;
  server: string;
  concurrency: number;
  phase: "all" | "generate" | "render";
  /** Working files: each kept app and every screenshot. */
  work: string;
  /** Where the results (JSON and a summary in Markdown) are written, to commit. */
  out: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../../..");

export function optionsFromEnv(env: Record<string, string | undefined> = process.env): EvalOptions {
  const list = (value: string | undefined, fallback: string[]) => (value ? value.split(",").map((s) => s.trim()).filter(Boolean) : fallback);
  const label = env.SURFACES_EVAL_LABEL ?? "run";
  return {
    label,
    models: list(env.SURFACES_EVAL_MODELS, ["claude-sonnet-5-5", "claude-opus-5-5"]),
    briefs: list(env.SURFACES_EVAL_BRIEFS, briefs.map((b) => b.id)),
    runs: Number(env.SURFACES_EVAL_RUNS ?? 1),
    budget: Number(env.SURFACES_EVAL_BUDGET ?? 5),
    server: env.SURFACES_EVAL_SERVER ?? "http://127.0.0.1:5220",
    concurrency: Number(env.SURFACES_EVAL_CONCURRENCY ?? 3),
    phase: (env.SURFACES_EVAL_PHASE as EvalOptions["phase"]) ?? "all",
    work: path.join(repo, "apps/recipes/.eval", label),
    out: path.join(repo, "docs/evals/app-generation/results"),
  };
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Runs `tasks` a few at a time. */
async function pool(tasks: (() => Promise<void>)[], size: number) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, size) }, async () => {
      while (next < tasks.length) await tasks[next++]!();
    }),
  );
}

/**
 * The whole eval: each brief on each model `runs` times, then every kept app drawn and checked in Chromium. It
 * needs the data server running (`pnpm serve`) and a key in the environment. A label can be run again: runs it
 * already holds are kept, so a stopped eval carries on and a second label can be compared with the first.
 */
export async function runEval(options: EvalOptions, log: (line: string) => void = console.log): Promise<EvalResults> {
  const dataSource = connectDataSource({ baseUrl: options.server });
  await dataSource.listSources({}).catch(() => {
    throw new Error(`No data server answered at ${options.server}. Start it with \`pnpm serve\`.`);
  });
  const appsDir = path.join(options.work, "apps");
  const shots = path.join(options.work, "shots");
  await mkdir(appsDir, { recursive: true });
  await mkdir(shots, { recursive: true });
  await mkdir(options.out, { recursive: true });
  const file = path.join(options.out, `${options.label}.json`);
  const results = await readJson<EvalResults>(file, { label: options.label, started: new Date().toISOString(), source: SOURCE_ID, runs: [], renders: [], notRun: [] });
  results.notRun = [];
  const save = async () => {
    await writeFile(file, `${JSON.stringify(results, null, 1)}\n`);
    await writeFile(path.join(options.out, `${options.label}.md`), summarise(results));
  };
  const spent = () => results.runs.reduce((sum, run) => sum + (run.cost ?? 0), 0);

  if (options.phase !== "render") {
    const wanted: { brief: Brief; model: string; run: number }[] = [];
    // Run 1 of every brief first, so a budget that runs out leaves each brief measured at least once.
    for (let run = 1; run <= options.runs; run++) for (const model of options.models) for (const brief of briefs.filter((b) => options.briefs.includes(b.id))) wanted.push({ brief, model, run });
    const tasks = wanted.map(({ brief, model, run }) => async () => {
      const id = `${options.label}-${brief.id}-${model.replace(/^claude-/, "")}-${run}`;
      if (results.runs.some((r) => r.id === id)) return;
      if (spent() >= options.budget) {
        results.notRun.push(id);
        return;
      }
      const { record, app } = await generate(brief, dataSource, { label: options.label, model, run });
      if (app) await writeFile(path.join(appsDir, `${record.id}.json`), `${JSON.stringify(app, null, 1)}\n`);
      results.runs.push(record);
      await save();
      log(`${record.id}: ${record.kept ? "kept" : "NOT kept"}, ${record.writes.length} write_app, ${record.fixRounds} refused, ${record.calls.length} calls, ${record.seconds.toFixed(0)}s, $${record.cost?.toFixed(3) ?? "?"} (label total $${spent().toFixed(2)})${record.errors.length > 0 ? `, ${record.errors.map((e) => e.code).join(" ")}` : ""}`);
    });
    await pool(tasks, options.concurrency);
  }

  if (options.phase !== "generate") {
    const pending = results.runs.filter((run) => run.kept && !results.renders.some((r) => r.id === run.id));
    if (pending.length > 0) {
      const port = Number(process.env.SURFACES_EVAL_PORT ?? 5330);
      const viewer = await startViewer(appsDir, port);
      const browser = await launch();
      try {
        for (const run of pending) {
          const app = await readJson<AppDocument | undefined>(path.join(appsDir, `${run.id}.json`), undefined);
          if (!app) continue;
          try {
            const render = await renderApp(browser, app, { id: run.id, viewer: `http://127.0.0.1:${port}`, server: options.server, shots, dataSource });
            results.renders.push(render);
            log(`${run.id}: ${render.pages.length} pages drawn, row ${render.rowOpens}, ${render.figures.length} figures (${render.figures.filter((f) => f.matches).length} match), ${render.clean ? "clean" : "NOT clean"}`);
          } catch (error) {
            log(`${run.id}: could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
          }
          await save();
        }
      } finally {
        await browser.close();
        await viewer.close();
      }
    }
  }
  results.runs.sort((a, b) => a.id.localeCompare(b.id));
  results.renders.sort((a, b) => a.id.localeCompare(b.id));
  await save();
  return results;
}
