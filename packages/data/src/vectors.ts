import { type Builder, Bool, DataType as ArrowType, type DataType, Dictionary, Float64, Int32, Int64, Null, Table, TimestampMillisecond, Utf8, type Vector, makeBuilder, vectorFromArray } from "apache-arrow";

/**
 * Arrow columns from plain values, without running text as code.
 *
 * Arrow's own `vectorFromArray` and `tableFromArrays` write the test for a missing value as source text and run it
 * (`new Function`). A page under a Content Security Policy without `'unsafe-eval'` refuses that, so a page that
 * carries its own rows drew nothing there: a mini-app in a locked-down web view, an embed on a strict site. These
 * build the same columns with the test as a function.
 */

const present = (value: unknown): boolean => value !== null && value !== undefined;

/** Every builder in the tree answers "is this a value" with a function, not with code written out and run. */
function withoutEval(builder: Builder): Builder {
  builder.isValid = present;
  for (const child of builder.children) withoutEval(child);
  return builder;
}

/** The type Arrow itself gives a column of plain values; undefined for lists and objects, whose types hold others. */
function plainType(values: readonly unknown[]): DataType | undefined {
  if (values.length === 0) return new Null();
  let nulls = 0;
  const counts = { number: 0, string: 0, bigint: 0, boolean: 0, date: 0, other: 0 };
  for (const value of values) {
    if (!present(value)) nulls += 1;
    else if (typeof value === "number") counts.number += 1;
    else if (typeof value === "string") counts.string += 1;
    else if (typeof value === "bigint") counts.bigint += 1;
    else if (typeof value === "boolean") counts.boolean += 1;
    else if (Object.prototype.toString.call(value) === "[object Date]") counts.date += 1;
    else counts.other += 1;
  }
  const all = (count: number): boolean => count + nulls === values.length;
  if (all(counts.number)) return new Float64();
  if (all(counts.string)) return new Dictionary(new Utf8(), new Int32());
  if (all(counts.bigint)) return new Int64();
  if (all(counts.boolean)) return new Bool();
  if (all(counts.date)) return new TimestampMillisecond();
  if (counts.other > 0 && counts.other + nulls === values.length) return undefined;
  throw new TypeError("Unable to infer Vector type from input values, explicit type declaration expected.");
}

/**
 * One Arrow column from values, as `vectorFromArray` builds it: numbers as Float64, text dictionary-encoded, whole
 * `bigint`s as Int64, true and false as Bool, dates as timestamps, with `null` and `undefined` as missing. Give
 * `type` to say what the column is. A column of lists or objects with no `type` is left to Arrow, which needs
 * `'unsafe-eval'` for it.
 */
export function vectorOf(values: readonly unknown[], type?: DataType): Vector {
  const columnType = type ?? plainType(values);
  if (!columnType) return vectorFromArray(values as unknown[]);
  const builder = withoutEval(makeBuilder({ type: columnType }));
  for (const value of values) builder.append(value);
  const vector = builder.finish().toVector();
  return ArrowType.isDictionary(vector.type) ? vector.memoize() : vector;
}

/** An Arrow table from columns of values by name, each built by `vectorOf`. */
export function tableOf(columns: Record<string, readonly unknown[]>): Table {
  return new Table(Object.fromEntries(Object.entries(columns).map(([name, values]) => [name, vectorOf(values)])));
}
