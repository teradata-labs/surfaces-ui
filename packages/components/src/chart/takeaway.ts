import { label as text, numberFormat } from "../locale/locale.js";
import type { EmphasisFact } from "./emphasis.js";
import type { Grid, ReadingInput } from "./reading.js";

/**
 * The short factual line a chart can print under itself (`summary: true`), written from the rows it drew and nothing
 * else: how the first and last points differ, the highest and lowest, how many marks are beyond a reference line,
 * and what the chart is only a sample of. It states, and never explains: no cause, no judgement, no "good" or "bad".
 * Empty when there is too little to say (under two values). Pure, in the reading's own words and formats.
 */
export function chartTakeaway(input: ReadingInput, grid: Grid, facts: EmphasisFact[]): string {
  const { rows, cols: given } = grid;
  // Whole amounts read without their empty cents ("$229,940", not "$229,940.00"): a line of prose is not a ledger.
  const cols = given.map((col) => ({ ...col, write: (value: unknown) => col.write(value).replace(/[.,]00(?=\D*$)/, "") }));
  const totals = !!input.stacked && cols.length > 1;
  const cells = totals
    ? rows.flatMap((row, r) => (row.missing ? [] : [{ name: row.name, value: cols.reduce((sum, col) => sum + (col.values[r] ?? 0), 0), write: cols[0]!.write }]))
    : cols.flatMap((col) => rows.flatMap((row, r) => (col.values[r] == null || row.missing ? [] : [{ name: cols.length > 1 ? `${row.name}, ${col.name}` : row.name, value: col.values[r]!, write: col.write }])));
  if (cells.length < 2) return "";
  const parts: string[] = [];
  // A single ordered series (a time, a number) is told from end to end first.
  const only = cols.length === 1 ? cols[0] : undefined;
  if (grid.ordered && only) {
    const seen = rows.map((row, r) => ({ name: row.name, value: only.values[r] ?? null })).filter((point): point is { name: string; value: number } => point.value !== null);
    if (seen.length > 1) {
      const [a, b] = [seen[0]!, seen[seen.length - 1]!];
      parts.push(text(b.value > a.value ? "chart.reading.rose" : b.value < a.value ? "chart.reading.fell" : "chart.reading.level", { measure: input.measures[0] ?? only.name, first: only.write(a.value), last: only.write(b.value) }));
    }
  }
  const high = cells.reduce((a, b) => (b.value > a.value ? b : a));
  const low = cells.reduce((a, b) => (b.value < a.value ? b : a));
  parts.push(text(totals ? "chart.reading.extremesTotal" : "chart.reading.extremes", { high: `${high.name}, ${high.write(high.value)}`, low: `${low.name}, ${low.write(low.value)}` }));
  // How many marks are beyond a line is the key beneath the chart's own sentence (and the reading's), so it is not said a third time.
  void facts;
  // A chart that holds only some of the rows says which, so the line is not read as the whole.
  const count = numberFormat().format(input.limit ?? 0);
  if (input.cut === "sample") parts.push(text("chart.sampleNote", { count }));
  else if (input.cut === "first") parts.push(text(input.sorted === "value" ? "chart.largestNote" : "chart.firstNote", { count }));
  return parts.join(" ");
}
