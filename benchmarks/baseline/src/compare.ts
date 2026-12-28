import { readFileSync } from "node:fs";
import path from "node:path";
import { median } from "./report.ts";
import { type CallRecord, finals, firstAnswers } from "./store.ts";

/** One column of the comparison: a name and the calls it holds (a results folder, one side of it). */
export interface CompareSet {
  name: string;
  /** The answers that stand (after any retry). */
  calls: CallRecord[];
  /** The first answer to each of `calls`: the same record where there was no retry. */
  first?: CallRecord[];
}

/**
 * Reads sets from a list like `HTML=/path/results/sonnet@html, Surfaces 0.1.0=/path/results/sonnet@surfaces`: a name, a
 * results folder that holds `calls.json`, and (after `@`) the side to keep. Build and edit records only (a chain's later steps are not compared).
 */
export function parseSets(spec: string, read: (file: string) => string = (f) => readFileSync(f, "utf8")): CompareSet[] {
  return spec
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const eq = item.indexOf("=");
      if (eq < 0) throw new Error(`"${item}" is not name=folder[@side].`);
      const name = item.slice(0, eq).trim();
      const [dir, side] = item.slice(eq + 1).trim().split("@");
      const all = (JSON.parse(read(path.join(dir!, "calls.json"))) as CallRecord[]).filter((c) => (!side || c.side === side) && (c.turn === "build" || c.turn === "edit") && c.status === "ok");
      const calls = finals(all);
      return { name, calls, first: firstAnswers(all, calls) };
    });
}

const fmt = (v: number | undefined, d = 0) => (v === undefined ? "–" : v.toFixed(d));
const money = (v: number | undefined) => (v === undefined ? "–" : `$${v.toFixed(v < 0.1 ? 3 : 2)}`);
const frac = (n: number, d: number) => (d === 0 ? "–" : `${n}/${d} (${Math.round((100 * n) / d)}%)`);

const checksOf = (c: CallRecord) => c.render?.checks ?? [];
/** Checks passed and checks asked, pooled over pages. */
export const pooled = (calls: CallRecord[]) => ({ pass: calls.reduce((n, c) => n + checksOf(c).filter((k) => k.pass).length, 0), total: calls.reduce((n, c) => n + checksOf(c).length, 0) });
const everyCheck = (c: CallRecord) => checksOf(c).length > 0 && checksOf(c).every((k) => k.pass);
const clean = (c: CallRecord) => !!c.render?.rendered && c.render.notices.length === 0 && c.render.alerts.length === 0 && c.render.consoleErrors === 0;
const med = (calls: CallRecord[], pick: (c: CallRecord) => number | undefined) => median(calls.map(pick).filter((v): v is number => v !== undefined));

/** Side-by-side markdown: the overall numbers, per eval and per check, for any number of sets. */
export function compareSets(sets: CompareSet[]): string {
  const header = (first: string) => `| ${first} | ${sets.map((s) => s.name).join(" | ")} |\n| --- | ${sets.map(() => "---").join(" | ")} |`;
  const row = (label: string, cell: (s: CompareSet) => string) => `| ${label} | ${sets.map(cell).join(" | ")} |`;
  const turn = (s: CompareSet, t: string) => s.calls.filter((c) => c.turn === t);
  const retried = (s: CompareSet) => s.calls.filter((c) => c.retry?.happened).length;
  const hasStrict = sets.some((s) => s.calls.some((c) => c.validity?.strictValid !== undefined));
  const anyRetry = sets.some((s) => s.calls.some((c) => c.retry));
  const out: string[] = ["# Comparison\n"];
  out.push("### Overall\n");
  out.push(
    [
      header("measure"),
      row("pages", (s) => String(s.calls.length)),
      ...(anyRetry
        ? [
            row("pages retried (one retry at most)", (s) => frac(retried(s), s.calls.length)),
            ...(hasStrict ? [row("valid, first answer, strict reader", (s) => frac((s.first ?? s.calls).filter((c) => c.validity?.strictValid ?? c.validity?.valid).length, (s.first ?? s.calls).length))] : []),
            row(hasStrict ? "valid, first answer (shipped reader)" : "valid, first answer", (s) => frac((s.first ?? s.calls).filter((c) => c.validity?.valid).length, (s.first ?? s.calls).length)),
            row("checks passed (pooled), first answer", (s) => { const p = pooled((s.first ?? s.calls)); return frac(p.pass, p.total); }),
            row("pages passing every check, first answer", (s) => frac((s.first ?? s.calls).filter(everyCheck).length, (s.first ?? s.calls).length)),
          ]
        : []),
      row(anyRetry ? "valid, with one retry" : "valid", (s) => frac(s.calls.filter((c) => c.validity?.valid).length, s.calls.length)),
      row(anyRetry ? "checks passed (pooled), with one retry" : "checks passed (pooled)", (s) => { const p = pooled(s.calls); return frac(p.pass, p.total); }),
      row(anyRetry ? "pages passing every check, with one retry" : "pages passing every check", (s) => frac(s.calls.filter(everyCheck).length, s.calls.length)),
      row("build checks passed (pooled)", (s) => { const p = pooled(turn(s, "build")); return frac(p.pass, p.total); }),
      row("edit checks passed (pooled)", (s) => { const p = pooled(turn(s, "edit")); return frac(p.pass, p.total); }),
      row("median output tokens, build", (s) => fmt(med(turn(s, "build"), (c) => c.usage?.output))),
      row("median output tokens, edit", (s) => fmt(med(turn(s, "edit"), (c) => c.usage?.output))),
      row("median seconds, build", (s) => fmt(med(turn(s, "build"), (c) => c.seconds))),
      row("median seconds, edit", (s) => fmt(med(turn(s, "edit"), (c) => c.seconds))),
      row("median cost, build", (s) => money(med(turn(s, "build"), (c) => c.usd))),
      row("median cost, edit", (s) => money(med(turn(s, "edit"), (c) => c.usd))),
      row(anyRetry ? "total cost, retries included" : "total cost", (s) => money(s.calls.reduce((n, c) => n + (c.usd ?? 0), 0))),
      ...(anyRetry ? [row("total cost, first answers only", (s) => money((s.first ?? s.calls).reduce((n, c) => n + (c.usd ?? 0), 0))), row("median seconds, build, first answer / with retry", (s) => `${fmt(med((s.first ?? s.calls).filter((c) => c.turn === "build"), (c) => c.seconds))} / ${fmt(med(turn(s, "build"), (c) => c.seconds))}`)] : []),
      row("pages with an axe violation", (s) => frac(s.calls.filter((c) => (c.render?.axeRules ?? 0) > 0).length, s.calls.length)),
      row("pages drawn clean", (s) => frac(s.calls.filter(clean).length, s.calls.length)),
      row("median judge overall", (s) => fmt(med(s.calls, (c) => c.judge?.overall || undefined), 1)),
    ].join("\n"),
  );

  const evals = [...new Set(sets.flatMap((s) => s.calls.map((c) => c.eval)))].sort();
  out.push(`\n### Checks passed per eval (pooled over build and edit, runs${anyRetry ? "; with one retry" : ""})\n`);
  out.push([header("eval"), ...evals.map((e) => row(e, (s) => { const p = pooled(s.calls.filter((c) => c.eval === e)); return frac(p.pass, p.total); }))].join("\n"));
  if (anyRetry) {
    out.push("\n### Checks passed per eval, first answer\n");
    out.push([header("eval"), ...evals.map((e) => row(e, (s) => { const p = pooled((s.first ?? s.calls).filter((c) => c.eval === e)); return frac(p.pass, p.total); }))].join("\n"));
  }

  const keys = new Map<string, string>();
  for (const s of sets) for (const c of s.calls) for (const k of checksOf(c)) keys.set(`${c.eval}.${c.turn}.${k.id}`, k.label);
  const rate = (s: CompareSet, key: string) => {
    const [e, t, id] = key.split(".") as [string, string, string];
    const pages = s.calls.filter((c) => c.eval === e && c.turn === t && checksOf(c).some((k) => k.id === id));
    return frac(pages.filter((c) => checksOf(c).find((k) => k.id === id)!.pass).length, pages.length);
  };
  const failing = [...keys.keys()].filter((k) => sets.some((s) => rate(s, k).startsWith("–") ? false : !/^(\d+)\/\1 /.test(rate(s, k)))).sort();
  out.push("\n### Checks that did not pass every time in some set (pages passing / pages)\n");
  out.push([header("eval.turn.check"), ...failing.map((k) => row(`${k} (${keys.get(k)})`, (s) => rate(s, k)))].join("\n"));
  return `${out.join("\n")}\n`;
}
