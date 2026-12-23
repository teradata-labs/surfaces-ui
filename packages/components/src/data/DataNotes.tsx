import { label } from "../locale/locale.js";
import { columnWords } from "./words.js";

/** Notices a view's readers should see: a filter it could not take, because its rows lack the column. */
const SHOWN = new Set(["FILTER_COLUMN_MISSING"]);

/** What every engine writes for a filter left out: "Not filtered by region: its rows have no region column." */
const MISSING = /^Not filtered by (.+): its rows have no .+ column\.$/s;

/**
 * The notice messages from a result header that are for the people reading the view. A filter left out for a missing
 * column is said in words, with the column as the page calls it (`labels`, a grid's `columns.labels`) or else as words
 * made from its name: "Not filtered by Month start: these rows have no such column." Any other message is kept as it came.
 */
export function dataNotes(notices: readonly { code: string; message: string }[] | undefined, labels?: Record<string, string>): string[] {
  const said = (n: { code: string; message: string }) => {
    const column = n.code === "FILTER_COLUMN_MISSING" ? MISSING.exec(n.message)?.[1] : undefined;
    return column === undefined ? n.message : label("filter.notFilteredBy", { column: labels?.[column]?.trim() || columnWords(column) });
  };
  return [...new Set((notices ?? []).filter((n) => SHOWN.has(n.code)).map(said))];
}

/**
 * Says under a view what it was not filtered by, in words: a page-wide filter
 * on a column the view's rows lack is left out by the engine, and the view is
 * drawn without it rather than failing.
 */
export function DataNotes({ notes }: { notes: readonly string[] | undefined }) {
  if (!notes || notes.length === 0) return null;
  return (
    <span className="sf-data-note" role="note">
      {notes.join(" ")}
    </span>
  );
}
