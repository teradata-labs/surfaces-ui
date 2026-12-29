import { type CallRecord, finals, firstAnswers } from "./store.ts";
import { TURNS, type Turn, turnIndex } from "./turns.ts";

export const median = (xs: number[]): number | undefined => {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1]! + s[mid]!) / 2;
};

const fmt = (v: number | undefined, digits = 1) => (v === undefined || Number.isNaN(v) ? "–" : v.toFixed(digits));
const money = (v: number | undefined) => (v === undefined ? "–" : `$${v.toFixed(v < 0.1 ? 3 : 2)}`);
const pct = (n: number, d: number) => (d === 0 ? "–" : `${Math.round((100 * n) / d)}% (${n}/${d})`);
const num = (xs: (number | undefined)[]) => xs.filter((x): x is number => typeof x === "number");

/** Share of required-element checks that passed on one page, 0 to 1. */
export const checkScore = (c: CallRecord): number | undefined => {
  const checks = c.render?.checks;
  return checks && checks.length > 0 ? checks.filter((k) => k.pass).length / checks.length : undefined;
};

const ok = (c: CallRecord) => c.status === "ok";

function row(calls: CallRecord[]): string[] {
  const done = calls.filter(ok);
  const valid = done.filter((c) => c.validity?.valid).length;
  const drawn = done.filter((c) => c.render?.rendered).length;
  return [
    String(calls.length),
    pct(valid, done.length),
    pct(drawn, done.length),
    pct(done.filter((c) => c.render?.rendered && c.render.notices.length === 0 && c.render.alerts.length === 0 && c.render.consoleErrors === 0).length, done.length),
    fmt(median(num(done.map((c) => c.usage?.output))), 0),
    fmt(median(num(done.map((c) => c.seconds))), 0),
    money(median(num(done.map((c) => c.usd)))),
    fmt(median(num(done.map(checkScore))) !== undefined ? 100 * median(num(done.map(checkScore)))! : undefined, 0),
    fmt(median(num(done.map((c) => c.render?.axeRules))), 0),
    fmt(median(num(done.map((c) => c.judge?.overall || undefined))), 1),
  ];
}

const HEAD = ["calls", "valid", "drawn", "drawn clean", "median output tokens", "median s", "median cost", "median checks %", "median axe rules", "median judge overall"];

function table(title: string, keys: string[], groups: [string[], CallRecord[]][]): string {
  const lines = [`| ${[...keys, ...HEAD].join(" | ")} |`, `| ${[...keys, ...HEAD].map(() => "---").join(" | ")} |`];
  for (const [labels, calls] of groups) lines.push(`| ${[...labels, ...row(calls)].join(" | ")} |`);
  return `### ${title}\n\n${lines.join("\n")}\n`;
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
}

const order = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** The report as Markdown: medians per model by side by eval and overall, build against edit, validity, checks and judge scores. */
export function report(everything: CallRecord[], meta: { label: string; spent?: number; judgeModel?: string } = { label: "run" }): string {
  // The answers that stand (after any retry); the first answers kept beside them have a section of their own.
  const calls = finals(everything);
  // The comparison tables hold the build and the first edit; the later steps of a chain have a section of their own.
  const compared = calls.filter((c) => c.side !== "live" && turnIndex(c.turn) <= 1);
  const chained = calls.filter((c) => c.side !== "live" && turnIndex(c.turn) >= 2);
  const live = calls.filter((c) => c.side === "live");
  const out: string[] = [`# Baseline benchmark report: ${meta.label}\n`];
  const errors = calls.filter((c) => c.status === "error");
  out.push(`${calls.length} model calls recorded (${compared.length} compared, ${live.length} live-track), ${errors.length} failed at the gateway.${meta.spent !== undefined ? ` Spend: ${money(meta.spent)} (generation and judge).` : ""} Judge: ${meta.judgeModel ?? "gemini-2.5-pro"}. "drawn clean" means no console error, no notice in place of a component and no failed query on the page. "valid" means: Surfaces, every message passed the package's validator and a root exists; HTML, a whole document whose scripts compile. "checks %" is the share of required elements found on the drawn page. Medians are over calls.\n`);

  out.push(table("Overall by model and side", ["model", "side"], [...groupBy(compared, (c) => `${c.model}\t${c.side}`)].sort((a, b) => order(a[0], b[0])).map(([k, v]) => [k.split("\t"), v] as [string[], CallRecord[]])));
  out.push(table("Overall by side", ["side"], [...groupBy(compared, (c) => c.side)].sort((a, b) => order(a[0], b[0])).map(([k, v]) => [[k], v] as [string[], CallRecord[]])));
  out.push(table("Build against edit", ["model", "side", "turn"], [...groupBy(compared, (c) => `${c.model}\t${c.side}\t${c.turn}`)].sort((a, b) => order(a[0], b[0])).map(([k, v]) => [k.split("\t"), v] as [string[], CallRecord[]])));
  out.push(table("By eval", ["model", "side", "eval"], [...groupBy(compared, (c) => `${c.model}\t${c.side}\t${c.eval}`)].sort((a, b) => order(a[0], b[0])).map(([k, v]) => [k.split("\t"), v] as [string[], CallRecord[]])));

  // Required elements: how often each was found, per side.
  const checkIds = new Map<string, string>();
  for (const c of compared) for (const k of c.render?.checks ?? []) checkIds.set(`${c.eval}.${c.turn}.${k.id}`, k.label);
  if (checkIds.size > 0) {
    const lines = ["| eval.turn.check | what | surfaces | html | elements |", "| --- | --- | --- | --- | --- |"];
    for (const [id, label] of [...checkIds].sort((a, b) => order(a[0], b[0]))) {
      const [e, t, k] = id.split(".") as [string, string, string];
      const cell = (side: string) => {
        const pages = compared.filter((c) => c.side === side && c.eval === e && c.turn === t && c.render);
        return pct(pages.filter((c) => c.render!.checks.find((x) => x.id === k)?.pass).length, pages.length);
      };
      lines.push(`| ${id} | ${label} | ${cell("surfaces")} | ${cell("html")} | ${cell("elements")} |`);
    }
    out.push(`### Required elements found\n\n${lines.join("\n")}\n`);
  }

  // Slips on the Surfaces side: the validator's own words.
  const slips = new Map<string, number>();
  for (const c of compared.filter((c) => c.side === "surfaces")) {
    const v = c.validity;
    if (v?.parseError) slips.set(`parse: ${v.parseError.slice(0, 90)}`, (slips.get(`parse: ${v.parseError.slice(0, 90)}`) ?? 0) + 1);
    for (const s of v?.slips ?? []) {
      const key = `${s.scope}: ${s.text.replace(/\d+/g, "N").slice(0, 110)}`;
      slips.set(key, (slips.get(key) ?? 0) + 1);
    }
  }
  if (slips.size > 0) out.push(`### Surfaces slips (what the validator said; none repaired)\n\n${[...slips].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `- ${n} x ${k}`).join("\n")}\n`);

  const htmlBad = compared.filter((c) => (c.side === "html" || c.side === "elements") && c.validity && !c.validity.valid);
  if (htmlBad.length > 0) out.push(`### HTML that was not a whole, parsing document\n\n${htmlBad.map((c) => `- ${c.id}: ${c.validity?.html ? `doctype ${c.validity.html.hasDoctype}, closed ${c.validity.html.htmlClosed}, scripts balanced ${c.validity.html.scriptsBalanced}, js errors ${c.validity.html.jsSyntaxErrors}` : "no html"}`).join("\n")}\n`);

  if (calls.some((c) => c.docs)) out.push(docsSection(calls));
  if (calls.some((c) => c.retry)) out.push(retrySection(everything, compared));

  if (chained.length > 0) out.push(chainSection(calls.filter((c) => c.side !== "live")));

  if (live.length > 0) {
    const lines = ["| model | eval | turn | run | valid | retried | SQL run | SQL failed | SQL ms | tokens out | s | cost | checks % | judge |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
    for (const c of live.sort((a, b) => order(a.id, b.id))) {
      lines.push(`| ${c.model} | ${c.eval} | ${c.turn} | ${c.run} | ${c.validity?.valid ? "yes" : c.status === "ok" ? "no" : "error"} | ${c.retry?.happened ? c.retry.trigger : c.retry ? "no" : "–"} | ${c.live?.statements ?? "–"} | ${c.live?.failed ?? "–"} | ${c.live?.sqlMs ?? "–"} | ${c.usage?.output ?? "–"} | ${fmt(c.seconds, 0)} | ${money(c.usd)} | ${fmt(checkScore(c) !== undefined ? 100 * checkScore(c)! : undefined, 0)} | ${c.judge?.overall ?? "–"} |`);
    }
    out.push(`## Live-query track (Surfaces only; not compared with HTML, which cannot query without a host)\n\nThe model gets table and column names, types and counts, no rows, and writes SQL that runs live on Teradata over a direct driver connection; each brief is a build and one edit. "SQL failed" counts statements the database refused while the page drew; with \`--retry\`, a page that ran refused statements (or whose reply failed validation) is retried once, and "retried" says why. Columns that hold names, contact details or free text are not in the schema and are refused in any statement.${liveTablesNote(calls) ? `\n\n${liveTablesNote(calls)}` : ""}\n\n${lines.join("\n")}\n`);
    const side = liveBesideDuckDb(calls);
    if (side) out.push(side);
  }
  if (errors.length > 0) out.push(`## Calls that failed\n\n${errors.map((c) => `- ${c.id}: ${c.error}`).join("\n")}\n`);
  return out.join("\n");
}


/** One chain: the steps of a (side, model, eval, run), in order. */
interface Chain6 {
  side: string;
  model: string;
  eval: string;
  run: number;
  steps: Map<Turn, CallRecord>;
}

function chains(calls: CallRecord[]): Chain6[] {
  const map = new Map<string, Chain6>();
  for (const c of calls) {
    const key = `${c.side}|${c.model}|${c.eval}|${c.run}`;
    const chain = map.get(key) ?? { side: c.side, model: c.model, eval: c.eval, run: c.run, steps: new Map() };
    chain.steps.set(c.turn, c);
    map.set(key, chain);
  }
  return [...map.values()];
}

/** Cost of each step added up from the build on, for steps up to `turn`; undefined when a step has no cost. */
export function cumulativeCost(chain: Chain6, turn: Turn): number | undefined {
  let sum = 0;
  for (const t of TURNS.slice(0, turnIndex(turn) + 1)) {
    const usd = chain.steps.get(t)?.usd;
    if (usd === undefined) return undefined;
    sum += usd;
  }
  return sum;
}

/**
 * The chain section: what each step cost and how it went, per side and model, so growth can be seen; the regressions each
 * step brought; the last step's judge score; and one row per eval.
 */
/** Docs mode: how often the model used the component-docs tool, which components it asked for, and what the results added. */
export function docsSection(calls: CallRecord[]): string {
  const used = calls.filter((c) => c.docs);
  const lines = ["| model | turn | calls made | made a tool call | components asked for (median) | tool calls (median) | result tokens est. (median) | tool errors |", "| --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const [key, group] of [...groupBy(used, (c) => `${c.model}\t${c.turn}`)].sort((a, b) => order(a[0], b[0]))) {
    const [model, turn] = key.split("\t") as [string, string];
    const d = group.map((c) => c.docs!);
    lines.push(`| ${model} | ${turn} | ${group.length} | ${pct(d.filter((x) => x.calls > 0).length, d.length)} | ${fmt(median(d.map((x) => x.names.length)), 0)} | ${fmt(median(d.map((x) => x.calls)), 0)} | ${fmt(median(d.map((x) => x.resultTokensEst)), 0)} | ${d.reduce((n, x) => n + x.errors, 0)} |`);
  }
  const asked = new Map<string, number>();
  for (const c of used) for (const n of c.docs!.names) asked.set(n, (asked.get(n) ?? 0) + 1);
  const top = [...asked].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n, k]) => `${n} (${k})`).join(", ");
  return `## Docs tool (Surfaces side)\n\nThe model could call \`component_docs\` and nothing else; these calls ran with \`--restricted\` in place of \`--safe-mode\`. Result tokens are an estimate of what the tool's answers added; the cost of the extra turns is in the other tables.\n\n${lines.join("\n")}\n\nComponents asked for: ${top || "none"}.\n`;
}

export function chainSection(calls: CallRecord[]): string {
  const all = chains(calls).filter((c) => c.steps.has("edit2"));
  const out: string[] = [];
  out.push(`## Chain: five edits in one conversation\n\nEach conversation is a build and five edits (\`edit\`, then \`edit2\` to \`edit5\`) in one history, the same words on both sides. A Surfaces edit sends only what changes and its messages are applied on the surface so far; an HTML edit sends the whole file again. "regressions" counts checks that passed at an earlier step and fail on this step's page (not counting checks the step itself asked to retire, nor checks that compare with the page before). A step that was invalid stays in the history as the model wrote it. Only the last step (\`edit5\`) is judged. ${all.length} chains.\n`);

  const perStep = ["| model | side | step | calls | median tokens in | median tokens out | median cost | median cumulative cost | median s | valid | step check % | median regressions | drawn clean |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  const keys = [...new Set(all.map((c) => `${c.model}\t${c.side}`))].sort(order);
  for (const key of keys) {
    const [model, side] = key.split("\t") as [string, string];
    const mine = all.filter((c) => c.model === model && c.side === side);
    for (const turn of TURNS) {
      const steps = mine.map((c) => c.steps.get(turn)).filter((r): r is CallRecord => !!r && r.status === "ok");
      if (steps.length === 0) continue;
      const cumulative = num(mine.map((c) => (c.steps.get(turn) ? cumulativeCost(c, turn) : undefined)));
      const checks = num(steps.map(checkScore));
      perStep.push(`| ${model} | ${side} | ${turn} | ${steps.length} | ${fmt(median(num(steps.map((r) => (r.usage ? r.usage.input + r.usage.cacheRead + r.usage.cacheWrite : undefined)))), 0)} | ${fmt(median(num(steps.map((r) => r.usage?.output))), 0)} | ${money(median(num(steps.map((r) => r.usd))))} | ${money(median(cumulative))} | ${fmt(median(num(steps.map((r) => r.seconds))), 0)} | ${pct(steps.filter((r) => r.validity?.valid).length, steps.length)} | ${checks.length ? fmt(100 * median(checks)!, 0) : "–"} | ${fmt(median(num(steps.map((r) => r.render?.regressions?.count))), 1)} | ${pct(steps.filter((r) => r.render?.rendered && r.render.notices.length === 0 && r.render.alerts.length === 0 && r.render.consoleErrors === 0).length, steps.length)} |`);
    }
  }
  out.push(`### Per step\n\n${perStep.join("\n")}\n`);

  const final = ["| model | side | chains | median total cost | median total s | valid steps (of 6) | median regressions at edit5 | median step checks passed at edit5 % | median judge overall at edit5 |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const key of keys) {
    const [model, side] = key.split("\t") as [string, string];
    const mine = all.filter((c) => c.model === model && c.side === side);
    const last = mine.map((c) => c.steps.get("edit5")).filter((r): r is CallRecord => !!r && r.status === "ok");
    const done = mine.filter((c) => c.steps.has("edit5"));
    const steps = mine.flatMap((c) => [...c.steps.values()]).filter((r) => r.status === "ok");
    final.push(`| ${model} | ${side} | ${mine.length} (${done.length} complete) | ${money(median(num(done.map((c) => cumulativeCost(c, "edit5")))))} | ${fmt(median(num(done.map((c) => TURNS.reduce((n, t) => n + (c.steps.get(t)?.seconds ?? 0), 0)))), 0)} | ${pct(steps.filter((r) => r.validity?.valid).length, steps.length)} | ${fmt(median(num(last.map((r) => r.render?.regressions?.count))), 1)} | ${fmt(median(num(last.map(checkScore)))! * 100, 0)} | ${fmt(median(num(last.map((r) => r.judge?.overall || undefined))), 1)} |`);
  }
  out.push(`### The whole chain\n\n${final.join("\n")}\n`);

  const evals = [...new Set(all.map((c) => c.eval))].sort(order);
  const byEval = ["| eval | side | chains | median total cost | valid steps (of 6) | median regressions at edit5 | median judge overall at edit5 |", "| --- | --- | --- | --- | --- | --- | --- |"];
  for (const e of evals)
    for (const side of ["surfaces", "html"]) {
      const mine = all.filter((c) => c.eval === e && c.side === side);
      if (mine.length === 0) continue;
      const last = mine.map((c) => c.steps.get("edit5")).filter((r): r is CallRecord => !!r && r.status === "ok");
      const steps = mine.flatMap((c) => [...c.steps.values()]).filter((r) => r.status === "ok");
      byEval.push(`| ${e} | ${side} | ${mine.length} | ${money(median(num(mine.filter((c) => c.steps.has("edit5")).map((c) => cumulativeCost(c, "edit5")))))} | ${pct(steps.filter((r) => r.validity?.valid).length, steps.length)} | ${fmt(median(num(last.map((r) => r.render?.regressions?.count))), 1)} | ${fmt(median(num(last.map((r) => r.judge?.overall || undefined))), 1)} |`);
    }
  out.push(`### By eval\n\n${byEval.join("\n")}\n`);

  const regress = new Map<string, number>();
  for (const c of all) for (const r of c.steps.values()) for (const id of r.render?.regressions?.ids ?? []) regress.set(`${c.eval}.${id}`, (regress.get(`${c.eval}.${id}`) ?? 0) + 1);
  if (regress.size > 0) out.push(`### Checks that regressed most often (counted at every step they were lost)\n\n${[...regress].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `- ${n} x ${k}`).join("\n")}\n`);
  return out.join("\n");
}

/**
 * First answer and with one retry, per side: how many calls were retried and why, then validity, checks, cost and time of the first
 * answer beside the answer that stands (the retry's cost and time are on top in the second column). A side with no failure is not retried.
 */
export function retrySection(all: CallRecord[], compared: CallRecord[]): string {
  const lines = ["| model | side | calls | retried | valid, first answer (shipped reader) | valid, first answer (strict reader) | valid, with one retry | checks %, first answer | checks %, with one retry | median cost, first answer | median cost, with one retry | median s, first answer | median s, with one retry |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  const ok2 = compared.filter((c) => c.status === "ok");
  for (const [key, mine] of [...groupBy(ok2, (c) => `${c.model}\t${c.side}`)].sort((a, b) => order(a[0], b[0]))) {
    const first = firstAnswers(all, mine);
    const checks = (xs: CallRecord[]) => fmt(median(num(xs.map(checkScore))) !== undefined ? 100 * median(num(xs.map(checkScore)))! : undefined, 0);
    // The first answer's own cost: a retried call's total less the retry.
    const firstCost = (c: CallRecord) => (c.retry?.happened ? (c.usd !== undefined && c.retry.usd !== undefined ? c.usd - c.retry.usd : undefined) : c.usd);
    const firstSeconds = (c: CallRecord) => (c.retry?.happened ? (c.seconds ?? 0) - (c.retry.seconds ?? 0) : c.seconds);
    lines.push(`| ${key.split("\t").join(" | ")} | ${mine.length} | ${mine.filter((c) => c.retry?.happened).length} | ${pct(first.filter((c) => c.validity?.valid).length, first.length)} | ${key.endsWith("\tsurfaces") ? pct(first.filter((c) => c.validity?.strictValid ?? c.validity?.valid).length, first.length) : "–"} | ${pct(mine.filter((c) => c.validity?.valid).length, mine.length)} | ${checks(first)} | ${checks(mine)} | ${money(median(num(mine.map(firstCost))))} | ${money(median(num(mine.map((c) => c.usd))))} | ${fmt(median(num(mine.map(firstSeconds))), 0)} | ${fmt(median(num(mine.map((c) => c.seconds))), 0)} |`);
  }
  const why = new Map<string, number>();
  for (const c of ok2) if (c.retry?.happened) why.set(`${c.side}: ${c.retry.trigger}`, (why.get(`${c.side}: ${c.retry.trigger}`) ?? 0) + 1);
  const reasons = [...why].map(([k, n]) => `- ${n} x ${k}`).join("\n");
  const failed = ok2.filter((c) => c.retry?.error).length;
  // What the shipped reader repaired in first answers, as it said it.
  const repaired = new Map<string, number>();
  for (const c of firstAnswers(all, ok2)) for (const note of new Set(c.validity?.repairs ?? [])) repaired.set(note.replace(/\(line \d+\)/, "(line N)").slice(0, 110), (repaired.get(note.replace(/\(line \d+\)/, "(line N)").slice(0, 110)) ?? 0) + 1);
  const repairs = [...repaired].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${n} x ${k}`).join("\n");
  return `### First answer and with one retry\n\nOne retry at most, in the same conversation, when the first answer is broken: Surfaces when it fails validation (the shipped repair loop's message is sent: its request text, what was repaired, and the problems that remain), HTML when the page throws, logs a console error as it loads or draws blank (those errors are sent). Edit turns continue from the answer that stands. Cost and time in the "with one retry" columns include the retry.\n\n${lines.join("\n")}\n${reasons ? `\nWhy calls were retried:\n\n${reasons}\n` : ""}${repairs ? `\nWhat the shipped reader repaired in first answers (so they did not count as failures):\n\n${repairs}\n` : ""}${failed ? `\n${failed} retr${failed === 1 ? "y" : "ies"} failed at the gateway; the first answer stands there.\n` : ""}`;
}

/**
 * Each brief's Surfaces-on-DuckDB result beside its Surfaces-on-Teradata result: the same model, eval, turn and run. The two pages are
 * written from different things (the DuckDB side is given the pulled tables, rows and all; the Teradata side only their shapes, and
 * computes from the base tables), so a check on a figure from the data may differ for that reason and not for a worse page. The SQL
 * columns are the live side's alone: the DuckDB pages' statements are not counted.
 */
/** Which tables the live pages were written against, from what the calls recorded: a sentence for the report (none when no call says). */
export function liveTablesNote(calls: CallRecord[]): string {
  const modes = [...new Set(calls.filter((c) => c.side === "live").map((c) => c.live?.tables).filter(Boolean))];
  if (modes.length === 0) return "";
  const text: Record<string, string> = {
    shaped: "**Tables: shaped.** The model was shown views in the account's own database with the DuckDB side's table names and columns (each computed live by the query that made the DuckDB table), as names, types and counts with no rows.",
    base: "**Tables: base.** The model was shown the real base tables of the field database, as names, types and counts with no rows.",
  };
  return `${modes.map((m) => text[m as string]).join(" ")}`;
}

export function liveBesideDuckDb(calls: CallRecord[]): string | undefined {
  const duck = new Map(calls.filter((c) => c.side === "surfaces" && ok(c)).map((c) => [`${c.model}\t${c.eval}\t${c.turn}\t${c.run}`, c]));
  const pairs = calls.filter((c) => c.side === "live" && ok(c)).flatMap((l) => {
    const d = duck.get(`${l.model}\t${l.eval}\t${l.turn}\t${l.run}`);
    return d ? [{ d, l }] : [];
  });
  if (pairs.length === 0) return undefined;
  const yes = (c: CallRecord) => (c.validity?.valid ? "yes" : "no");
  const checks = (c: CallRecord) => (checkScore(c) === undefined ? "–" : fmt(100 * checkScore(c)!, 0));
  const lines = [
    "| model | eval | turn | run | valid (DuckDB / Teradata) | checks % (DuckDB / Teradata) | output tokens (DuckDB / Teradata) | seconds (DuckDB / Teradata) | SQL run | SQL failed | SQL ms |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const { d, l } of pairs.sort((a, b) => order(a.l.id, b.l.id)))
    lines.push(`| ${l.model} | ${l.eval} | ${l.turn} | ${l.run} | ${yes(d)} / ${yes(l)} | ${checks(d)} / ${checks(l)} | ${d.usage?.output ?? "–"} / ${l.usage?.output ?? "–"} | ${fmt(d.seconds, 0)} / ${fmt(l.seconds, 0)} | ${l.live?.statements ?? "–"} | ${l.live?.failed ?? "–"} | ${l.live?.sqlMs ?? "–"} |`);
  return `### Surfaces on DuckDB beside Surfaces on Teradata\n\nThe same model, eval, turn and run. The DuckDB page is given the pulled tables (names, types and every row); the Teradata page only the tables' shapes, and computes everything from them in SQL, so a check on a figure from the data can differ for that reason and not for a worse page. SQL columns are the Teradata page's own.${liveTablesNote(calls) ? `\n\n${liveTablesNote(calls)} In shaped mode the tables match the DuckDB side's by name and column; the rows are not in the prompt, the types are Teradata's, the SQL is Teradata's.` : ""}\n\n${lines.join("\n")}\n`;
}
