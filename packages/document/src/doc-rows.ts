import { DATA_LIMITS, type DataRow, parseDelimited, rowColumns } from "./doc-data.js";

/**
 * Changes to a table's own rows, one cell or one block at a time: what a person does in a grid, typing or pasting
 * from a spreadsheet. Each answers with new rows and leaves what it was given alone. A column is a key every row
 * has, in the order of the first row, so a column with nothing in it yet is still there.
 */

/** What typed or pasted text is as a cell: nothing is null, a plain number is a number, anything else the words. */
export function cellFromText(text: string): unknown {
  const words = text.trim();
  if (words === "") return null;
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(words) ? Number(words) : words;
}

/** A name no column has yet: `column_3`, or the wanted name with a number after it. */
export function freshColumnName(columns: readonly string[], wanted?: string): string {
  const base = wanted?.trim() || `column_${columns.length + 1}`;
  let made = base;
  for (let n = 2; columns.includes(made); n++) made = `${base}_${n}`;
  return made;
}

/** The rows with every column in every row, in one order. */
function squared(rows: readonly DataRow[], columns: readonly string[]): DataRow[] {
  return rows.map((row) => Object.fromEntries(columns.map((column) => [column, row[column] ?? null])));
}

/** Sets one cell. */
export function setRowCell(rows: readonly DataRow[], row: number, column: string, value: unknown): DataRow[] {
  return rows.map((each, at) => (at === row ? { ...each, [column]: value } : each));
}

/** Adds an empty row after `after` (at the end when left out). */
export function addRow(rows: readonly DataRow[], after?: number): DataRow[] {
  const columns = rowColumns(rows);
  const empty = Object.fromEntries(columns.map((column) => [column, null]));
  const at = after === undefined ? rows.length : Math.min(rows.length, after + 1);
  return [...rows.slice(0, at), empty, ...rows.slice(at)];
}

export function removeRow(rows: readonly DataRow[], row: number): DataRow[] {
  return rows.filter((_, at) => at !== row);
}

/** Adds an empty column at the end, under a name no column has. Answers with the name too. */
export function addColumn(rows: readonly DataRow[], wanted?: string): { rows: DataRow[]; column: string } {
  const columns = rowColumns(rows);
  const column = freshColumnName(columns, wanted);
  const base = rows.length > 0 ? rows : [{}];
  return { rows: squared(base, [...columns, column]), column };
}

export function removeColumn(rows: readonly DataRow[], column: string): DataRow[] {
  return squared(rows, rowColumns(rows).filter((each) => each !== column));
}

/** Gives a column another name, in its place. A name another column has, or none, changes nothing. */
export function renameColumn(rows: readonly DataRow[], column: string, to: string): DataRow[] {
  const name = to.trim();
  const columns = rowColumns(rows);
  if (!name || name === column || columns.includes(name) || !columns.includes(column)) return [...rows];
  return rows.map((row) => Object.fromEntries(columns.map((each) => [each === column ? name : each, row[each] ?? null])));
}

export interface PastedRows {
  rows: DataRow[];
  /** How many cells were filled, for saying so. */
  cells: number;
}

/**
 * Puts a block of copied cells (tabs or commas between cells, a line a row, as a spreadsheet copies them) into the
 * rows, its first cell at `row` of `column`, growing the table with rows and columns as the block needs. With
 * `headings` the block's first line names the columns from `column` on, and the rest fills from the first row:
 * what pasting into a column's name does. Throws, saying why, when the block would pass what a document keeps.
 */
export function pasteCells(rows: readonly DataRow[], row: number, column: string, text: string, options: { headings?: boolean } = {}): PastedRows {
  // One line with nothing between its cells is one cell, whatever it holds: a sentence with commas is not a row.
  const block = /[\t\n\r]/.test(text.trim()) ? parseDelimited(text.replace(/\r?\n$/, "")) : [[text]];
  let columns = rowColumns(rows);
  const first = Math.max(0, columns.indexOf(column));
  const width = Math.max(0, ...block.map((line) => line.length));
  if (first + width > DATA_LIMITS.columns) throw new Error(`That would make more than ${DATA_LIMITS.columns} columns.`);
  let lines = block;
  let next = squared(rows, columns);
  if (options.headings) {
    const [head = [], ...rest] = block;
    lines = rest;
    head.forEach((given, at) => {
      const was = columns[first + at];
      const others = columns.filter((_, each) => each !== first + at);
      const name = freshColumnName(others, given.trim() || was || undefined);
      if (was === undefined) next = addColumn(next, name).rows;
      else if (name !== was) next = renameColumn(next, was, name);
      columns = rowColumns(next);
    });
  }
  while (columns.length < first + width) {
    next = addColumn(next).rows;
    columns = rowColumns(next);
  }
  const start = options.headings ? 0 : row;
  if (start + lines.length > DATA_LIMITS.rows) throw new Error(`That would make more than ${DATA_LIMITS.rows.toLocaleString("en-US")} rows.`);
  while (next.length < start + lines.length) next = addRow(next);
  let cells = 0;
  next = next.map((each, at) => {
    const line = lines[at - start];
    if (!line) return each;
    const filled = { ...each };
    line.forEach((value, across) => {
      filled[columns[first + across]!] = cellFromText(value);
      cells++;
    });
    return filled;
  });
  return { rows: next, cells };
}
