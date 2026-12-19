import { briefs } from "./briefs.js";
import type { RunRecord } from "./generate.js";
import type { RenderRecord } from "./render.js";
import type { EvalResults } from "./run.js";

/**
 * What kind of problem a `validateApp` message is, by its wording with the names taken out, so the same mistake in
 * two apps counts as one kind.
 */
export function problemKind(message: string): string {
  return message
    .replace(/"[^"]*"/g, "“…”")
    .replace(/`[^`]*`/g, "“…”")
    .replace(/\/[@\w[\]/.-]+/g, "/…")
    .replace(/\b\d+\b/g, "N")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

/** Every problem `validateApp` reported under a label, grouped by kind, most frequent first. */
export function groupProblems(runs: RunRecord[]): { kind: string; count: number; runs: number; models: string[]; example: string }[] {
  const groups = new Map<string, { count: number; runs: Set<string>; models: Set<string>; example: string }>();
  for (const run of runs) {
    for (const write of run.writes) {
      for (const problem of write.problems) {
        const kind = problemKind(problem.message);
        const group = groups.get(kind) ?? { count: 0, runs: new Set<string>(), models: new Set<string>(), example: `${problem.path}: ${problem.message}` };
        group.count++;
        group.runs.add(run.id);
        group.models.add(run.model);
        groups.set(kind, group);
      }
    }
  }
  return [...groups.entries()].map(([kind, g]) => ({ kind, count: g.count, runs: g.runs.size, models: [...g.models].sort(), example: g.example })).sort((a, b) => b.runs - a.runs || b.count - a.count);
}

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
const k = (tokens: number) => `${(tokens / 1000).toFixed(1)}k`;
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

/** One row for a brief on a model: its runs added up or averaged, and what the browser found. */
function briefRow(brief: string, runs: RunRecord[], renders: RenderRecord[]): string {
  const kept = runs.filter((r) => r.kept);
  const drawn = renders.filter((r) => kept.some((run) => run.id === r.id));
  const figures = drawn.flatMap((r) => r.figures);
  const withList = drawn.filter((r) => r.rowOpens !== "no list opens a record");
  return `| ${brief} | ${kept.length}/${runs.length} | ${runs.filter((r) => r.kept && r.fixRounds === 0).length}/${runs.length} | ${mean(runs.map((r) => r.writes.length)).toFixed(1)} | ${mean(runs.map((r) => r.fixRounds)).toFixed(1)} | ${mean(runs.map((r) => r.calls.length)).toFixed(1)} | ${k(mean(runs.map((r) => r.usage.input)))} | ${k(mean(runs.map((r) => r.usage.cacheWrite)))} | ${k(mean(runs.map((r) => r.usage.cacheRead)))} | ${k(mean(runs.map((r) => r.usage.output)))} | $${mean(runs.map((r) => r.cost ?? 0)).toFixed(3)} | ${mean(runs.map((r) => r.seconds)).toFixed(0)} | ${mean(kept.map((r) => r.routes)).toFixed(1)} | ${mean(kept.map((r) => r.components)).toFixed(1)} | ${drawn.filter((r) => r.clean).length}/${drawn.length} | ${withList.filter((r) => r.rowOpens === "opened").length}/${withList.length} | ${figures.filter((f) => f.matches).length}/${figures.length} |`;
}

const HEAD = [
  "| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
];

/**
 * The results of one label in Markdown: a table for each model (a row for each brief; counts are of runs, token
 * and time columns are means per run), the problems `validateApp` reported, and what the browser found.
 */
export function summarise(results: EvalResults): string {
  const lines: string[] = [`# ${results.label}`, "", `Started ${results.started}, on the source "${results.source ?? "retail"}". ${results.runs.length} runs, $${results.runs.reduce((s, r) => s + (r.cost ?? 0), 0).toFixed(2)} at list prices.`, ""];
  const models = [...new Set(results.runs.map((r) => r.model))].sort();
  for (const model of models) {
    const runs = results.runs.filter((r) => r.model === model);
    lines.push(`## ${model}`, "", ...HEAD);
    for (const brief of briefs) {
      const mine = runs.filter((r) => r.brief === brief.id);
      if (mine.length > 0) lines.push(briefRow(brief.id, mine, results.renders));
    }
    lines.push(briefRow("**All**", runs, results.renders), "");
    const served = new Set(runs.flatMap((r) => r.calls.map((c) => c.model)));
    if (served.size > 1 || (served.size === 1 && !served.has(model))) lines.push(`Answered by: ${[...served].join(", ")}.`, "");
  }
  const groups = groupProblems(results.runs);
  lines.push("## Problems validateApp reported", "");
  if (groups.length === 0) lines.push("None.", "");
  else {
    lines.push("| Kind | Times | Runs | Models | Example |", "|---|---|---|---|---|");
    for (const g of groups) lines.push(`| ${cell(g.kind)} | ${g.count} | ${g.runs} | ${g.models.map((m) => m.replace(/^claude-/, "")).join(", ")} | ${cell(g.example.slice(0, 260))} |`);
    lines.push("");
  }
  const failed = results.runs.filter((r) => !r.kept || r.errors.length > 0);
  if (failed.length > 0) {
    lines.push("## Runs that kept no app, or reported an error", "");
    for (const run of failed) lines.push(`- ${run.id}: ${run.kept ? "kept" : "not kept"}; ${run.errors.map((e) => `${e.code}: ${e.message}`).join("; ") || "no error reported"}. Said: ${cell(run.said.slice(0, 400)) || "(nothing)"}`);
    lines.push("");
  }
  const unclean = results.renders.filter((r) => !r.clean || r.rowOpens === "did not open" || r.figures.some((f) => !f.matches));
  if (unclean.length > 0) {
    lines.push("## What the browser found", "");
    for (const render of unclean) {
      for (const page of render.pages) {
        const found = [...page.consoleErrors.map((t) => `console: ${t}`), ...page.notices.map((t) => `notice: ${t}`), ...page.alerts.map((t) => `failed query: ${t}`), ...page.axe.map((t) => `axe: ${t}`)];
        if (found.length > 0) lines.push(`- ${render.id} \`${page.address}\`: ${cell([...new Set(found)].slice(0, 6).join("; ").slice(0, 900))}`);
      }
      if (render.rowOpens === "did not open") lines.push(`- ${render.id}: a row did not open its record.`);
      for (const figure of render.figures.filter((f) => !f.matches)) lines.push(`- ${render.id}: “${figure.label}” shows ${figure.shown}; the database gives ${figure.expected}.`);
    }
    lines.push("");
  }
  if (results.notRun.length > 0) lines.push("## Not run (budget spent)", "", results.notRun.map((id) => `- ${id}`).join("\n"), "");
  return `${lines.join("\n")}\n`;
}
