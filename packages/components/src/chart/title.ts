import { columnWordsInSentence } from "../data/words.js";
import { label as text } from "../locale/locale.js";

/**
 * The heading a chart can be given from what it already knows, in the words its reading uses: the measures it draws
 * "by" its x column ("Revenue by region"), sentence case, with the split column named when there is one. A column's
 * name is made readable (`columnWords`: underscores and camelCase become spaces); an author's own words (a measure's `label`, `xTitle`) are kept
 * as written. Pure. The renderer draws it for a chart whose author gave neither a `title` nor a `label`, and tells the
 * author, since a heading they wrote says more.
 */
export function chartHeading(input: { measures: string[]; x: string; xTitle?: string; xGrain?: string; splitBy?: string }): string {
  // A measure is the author's label or "sum of wait_days": only its underscores are undone; the columns are read as `columnWords` does.
  const measure = (name: string) => name.replaceAll("_", " ");
  const readable = columnWordsInSentence;
  const measures = input.measures.map(measure).join(", ");
  const split = input.splitBy ? text("chart.reading.split", { by: readable(input.splitBy) }) : "";
  const x = input.xTitle ?? input.xGrain ?? readable(input.x);
  // A measure that already says it ("Revenue by month" over months) is not followed by the same words again.
  const said = measures.toLowerCase().endsWith(` by ${x.toLowerCase()}`);
  const heading = said && !input.splitBy ? measures : text("chart.heading", { measures, x, split });
  return heading.charAt(0).toUpperCase() + heading.slice(1);
}
