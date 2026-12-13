import type { SqlEditorDialect } from "./sqlDialects.js";

/** A function the editor offers: its name, the arguments it must have, how it is written and what it gives. */
export interface SqlFunction {
  name: string;
  /** The arguments filled in when it is taken, each a place to type over. */
  args: readonly string[];
  /** How it is written, optional arguments included: shown beside the name. */
  shape: string;
  about: string;
}

const fn = (name: string, shape: string, about: string): SqlFunction => ({
  name,
  // The required arguments are those outside the square brackets.
  args: shape.replace(/\[[^\]]*\]/g, "").split(",").map((a) => a.trim()).filter(Boolean),
  shape: `(${shape})`,
  about,
});

/** What every dialect here has. */
const COMMON: SqlFunction[] = [
  fn("count", "expr", "How many rows have a value; count(*) counts every row."),
  fn("sum", "expr", "The total of a number over the rows."),
  fn("avg", "expr", "The mean of a number over the rows."),
  fn("min", "expr", "The least value."),
  fn("max", "expr", "The greatest value."),
  fn("coalesce", "value, fallback", "The first of its arguments that is not null."),
  fn("nullif", "value, other", "Null when the two are equal, the first otherwise: nullif(total, 0) guards a division."),
  fn("cast", "expr AS type", "The value as another type."),
  fn("abs", "number", "The number without its sign."),
  fn("round", "number [, places]", "The number rounded, to whole or to so many places."),
  fn("floor", "number", "The whole number at or below it."),
  fn("ceil", "number", "The whole number at or above it."),
  fn("lower", "text", "The text in lower case."),
  fn("upper", "text", "The text in upper case."),
  fn("trim", "text", "The text without spaces at its ends."),
  fn("substring", "text FROM start [FOR length]", "Part of a text, counted from 1."),
  fn("extract", "part FROM date", "One part of a date or time: year, month, day, hour."),
  fn("row_number", "", "Window: the row's place in its partition, 1, 2, 3. Follow with OVER (PARTITION BY … ORDER BY …)."),
  fn("rank", "", "Window: the row's rank in its partition, with gaps after ties. Follow with OVER (…)."),
  fn("dense_rank", "", "Window: the row's rank in its partition, without gaps. Follow with OVER (…)."),
  fn("lag", "expr [, offset]", "Window: the value from a row before this one. Follow with OVER (… ORDER BY …)."),
  fn("lead", "expr [, offset]", "Window: the value from a row after this one. Follow with OVER (… ORDER BY …)."),
  fn("first_value", "expr", "Window: the value from the first row of the frame. Follow with OVER (…)."),
  fn("last_value", "expr", "Window: the value from the last row of the frame. Follow with OVER (…)."),
];

const POSTGRES: SqlFunction[] = [
  fn("date_trunc", "'month', date", "The date cut down to the start of its year, quarter, month, week, day or hour."),
  fn("date_part", "'year', date", "One part of a date or time, as a number."),
  fn("string_agg", "text, ', '", "The rows' texts joined into one, with a separator."),
  fn("array_agg", "expr", "The rows' values gathered into a list."),
  fn("concat", "text, more", "Texts joined end to end; nulls are left out."),
  fn("length", "text", "How many characters the text has."),
  fn("replace", "text, from, to", "The text with every `from` changed to `to`."),
  fn("split_part", "text, delimiter, n", "The nth piece of a text cut at a delimiter."),
  fn("regexp_replace", "text, pattern, replacement", "The text with what a regular expression matches replaced."),
  fn("to_char", "value, 'YYYY-MM-DD'", "A date or number written in a format."),
  fn("greatest", "a, b", "The largest of its arguments."),
  fn("least", "a, b", "The smallest of its arguments."),
  fn("percentile_cont", "0.5", "A percentile, interpolated. Follow with WITHIN GROUP (ORDER BY expr)."),
  fn("generate_series", "start, stop [, step]", "A row for each value from start to stop."),
  fn("now", "", "The date and time now."),
];

const DUCKDB: SqlFunction[] = [
  ...POSTGRES.filter((f) => f.name !== "percentile_cont" && f.name !== "to_char"),
  fn("strftime", "date, '%Y-%m-%d'", "A date or time written in a format."),
  fn("strptime", "text, '%Y-%m-%d'", "A text read as a date or time in a format."),
  fn("date_diff", "'day', start, end", "How many year, month, day or hour boundaries lie between two dates."),
  fn("median", "expr", "The middle value."),
  fn("quantile_cont", "expr, 0.5", "A percentile, interpolated."),
  fn("approx_count_distinct", "expr", "About how many different values, quickly."),
  fn("list", "expr", "The rows' values gathered into a list."),
  fn("unnest", "list", "A row for each item of a list."),
  fn("arg_max", "value, by", "The value on the row where `by` is greatest."),
  fn("arg_min", "value, by", "The value on the row where `by` is least."),
  fn("regexp_matches", "text, pattern", "Whether the text matches a regular expression."),
  fn("regexp_extract", "text, pattern [, group]", "What a regular expression matches in the text."),
  fn("read_parquet", "'file.parquet'", "A Parquet file, or a pattern of files, read as a table."),
  fn("read_csv", "'file.csv'", "A CSV file read as a table, its columns and types worked out."),
  fn("read_json", "'file.json'", "A JSON file read as a table."),
];

const TERADATA: SqlFunction[] = [
  fn("trunc", "date, 'MM'", "The date cut down to the start of its year (YYYY), quarter (Q), month (MM) or week (D)."),
  fn("add_months", "date, months", "The date so many months later, or earlier when negative."),
  fn("last_day", "date", "The last day of the date's month."),
  fn("months_between", "later, earlier", "How many months lie between two dates."),
  fn("to_char", "value, 'YYYY-MM-DD'", "A date or number written in a format."),
  fn("to_date", "text, 'YYYY-MM-DD'", "A text read as a date in a format."),
  fn("zeroifnull", "number", "The number, or 0 when it is null."),
  fn("nullifzero", "number", "The number, or null when it is 0: guards a division."),
  fn("nvl", "value, fallback", "The value, or the fallback when it is null."),
  fn("oreplace", "text, from, to", "The text with every `from` changed to `to`."),
  fn("otranslate", "text, from, to", "The text with each character of `from` changed to the one at its place in `to`."),
  fn("strtok", "text, delimiter, n", "The nth piece of a text cut at a delimiter."),
  fn("regexp_replace", "text, pattern, replacement", "The text with what a regular expression matches replaced."),
  fn("regexp_substr", "text, pattern", "What a regular expression matches in the text."),
  fn("character_length", "text", "How many characters the text has."),
  fn("index", "text, part", "Where `part` starts in the text, counted from 1; 0 when it is not there."),
  fn("percentile_cont", "0.5", "A percentile, interpolated. Follow with WITHIN GROUP (ORDER BY expr)."),
  fn("hashrow", "column", "The row hash of its arguments: how evenly a primary index would spread the rows."),
  fn("greatest", "a, b", "The largest of its arguments."),
  fn("least", "a, b", "The smallest of its arguments."),
];

/** The functions each dialect's editor offers, with how they are written. Not every function there is: the ones written daily. */
export const SQL_FUNCTIONS: Record<SqlEditorDialect, readonly SqlFunction[]> = {
  standard: COMMON,
  postgres: [...COMMON, ...POSTGRES],
  duckdb: [...COMMON, ...DUCKDB],
  teradata: [...COMMON, ...TERADATA],
};
