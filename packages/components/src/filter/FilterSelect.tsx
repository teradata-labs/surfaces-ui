import { type DataSource, type FilterSpec, chosenValues, collect, selectValues } from "@surfaces-ui/data";
import { AggregateFunction, SortDirection } from "@surfaces-ui/proto";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChipGroup } from "../controls/Choices.js";
import type { OnContext } from "../controls/context.js";
import { Select } from "../controls/Fields.js";
import { SegmentedControl } from "../controls/SegmentedControl.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { formatCell } from "../data/format.js";
import { wordsOf } from "../data/words.js";
import { messageOf } from "../data/useRowWindow.js";
import { statesRequired } from "../form/required.js";
import { label as words } from "../locale/locale.js";

/** The value a filter holds: what the column is compared with. */
export type FilterValue = string | number | boolean;

/** One choice: the words a person reads, and the value the column is filtered to. */
export interface FilterSelectOption {
  label: string;
  value: FilterValue;
}

/** What a choice changed: the whole filter list, and the value (a list with `multiple`; null when cleared). */
export interface FilterSelectChange {
  filters: FilterSpec[];
  value: FilterValue | FilterValue[] | null;
}

/** The most values read from the database, and the most `segmented` draws before it becomes a select. */
export const FILTER_SELECT_LIMIT = 50;
export const FILTER_SEGMENTS_LIMIT = 6;

export interface FilterSelectProps {
  /** What is chosen, shown above the control: "Tier". */
  label: string;
  /** The column filtered to the choice. */
  column: string;
  /** The page's filter list. The choice is read from it and written back beside the filters it does not own. */
  filters?: FilterSpec[];
  /** The choice, where there is no filter list to read it from. */
  value?: FilterValue | FilterValue[] | null;
  /** Every choice, as the whole new list and value. Called with an empty list's `value: null` when cleared. */
  onChange(change: FilterSelectChange): void;
  /** The choices, in this order: text, or `{ label, value }`. */
  options?: readonly (string | FilterSelectOption)[];
  /** Where the choices come from when no `options` are given: the distinct values of `column` in `sql`, read by the engine. */
  sourceId?: string;
  sql?: string;
  /** "select" (the default) or "segmented", a bar of up to six choices that becomes a select past that. */
  display?: "select" | "segmented";
  /** Any number of values may be chosen (`in`), drawn as chips. */
  multiple?: boolean;
  /** Leave out "All", for a page that must always have a choice. */
  required?: boolean;
  /** Shows a code among the choices as words (`IN_PROGRESS` as "In progress") unless the choice has a label of its own. What is written to the filter is still the code. */
  words?: boolean;
  /** Told what a person chose, for an agent's next turn. */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

/** The key of a choice whose value is empty text, which would be taken for "All". */
const EMPTY = "\u0000empty";
const same = (a: FilterValue, b: FilterValue) => String(a) === String(b);
const asOption = (option: string | FilterSelectOption): FilterSelectOption => (typeof option === "string" ? { label: option, value: option } : option);

/** A value as an array gives it: whole numbers stay numbers, so the column is compared with a number and not its text. */
function plain(value: unknown): FilterValue {
  if (typeof value === "bigint") return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "string") return value;
  return String(value);
}

/** The distinct values of a column in a query, by value, as the engine groups them. */
async function distinctValues(dataSource: DataSource, sourceId: string, sql: string, column: string, signal: AbortSignal): Promise<FilterSelectOption[]> {
  const result = await collect(
    dataSource.execute(
      { sourceId, query: { baseSql: sql, groupBy: [column], aggregates: [{ function: AggregateFunction.COUNT, alias: "sf_count" }], sorts: [{ column, direction: SortDirection.ASC }], page: { limit: FILTER_SELECT_LIMIT } } },
      { signal },
    ),
  );
  const values = result.table.getChildAt(0);
  const type = result.table.schema.fields[0]?.type;
  return Array.from({ length: result.table.numRows }, (_, row) => values?.get(row))
    .filter((value) => value != null)
    .map((value) => ({ label: type ? formatCell(value, type).text : String(value), value: plain(value) }));
}

/**
 * A labelled choice of one column's values that writes an `eq` filter into the page's shared list (or `in` with
 * `multiple`), keeping every other filter; "All" takes it off. The choices are given (`options`) or the distinct
 * values of the column, read by the engine (`sourceId` and `sql`), never from rows in the browser. It reads the choice
 * from the list, so what the page's data says is what it shows. `display: "segmented"` is one bar for a few choices;
 * `multiple` is a row of chips.
 */
export function FilterSelect(props: FilterSelectProps) {
  const { label, column, filters, value, onChange, options, sourceId, sql, display = "select", multiple, required, words: wordy, onContext, className } = props;
  const dataSource = useDataSource(props.dataSource);
  const [read, setRead] = useState<{ key: string; options: FilterSelectOption[] } | undefined>();
  const [problem, setProblem] = useState<{ key: string; message: string } | undefined>();
  const fromEngine = options === undefined && sourceId !== undefined && sql !== undefined;
  const key = `${sourceId}\u0000${sql}\u0000${column}`;

  useEffect(() => {
    if (!fromEngine || sourceId === undefined || sql === undefined) return;
    const controller = new AbortController();
    distinctValues(dataSource, sourceId, sql, column, controller.signal)
      .then((found) => !controller.signal.aborted && (setRead({ key, options: found }), setProblem(undefined)))
      .catch((error: unknown) => !controller.signal.aborted && setProblem({ key, message: messageOf(error) }));
    return () => controller.abort();
  }, [dataSource, fromEngine, sourceId, sql, column, key]);

  const chosen: FilterValue[] = filters ? chosenValues(filters, column) : value == null ? [] : Array.isArray(value) ? value : [value];
  const offered = useMemo(() => {
    const found = options ? options.map(asOption) : read?.key === key ? read.options : [];
    // Words for a code that has no label of its own: a plain text choice, or a value the engine read (its label is its text).
    return wordy ? found.map((one, at) => (typeof one.value === "string" && (options ? typeof options[at] === "string" : true) ? { ...one, label: wordsOf(one.label) ?? one.label } : one)) : found;
  }, [options, read, key, wordy]);
  // A value the page holds that the choices do not list is still shown, so what is filtered is never hidden. An empty
  // value is no filter at all (a form that starts a choice as "" has chosen nothing), so it is not shown as a choice.
  const choices = [...offered, ...chosen.filter((one) => String(one) !== "" && !offered.some((o) => same(o.value, one))).map((one) => ({ label: wordy && typeof one === "string" ? (wordsOf(one) ?? one) : String(one), value: one }))];

  const commit = (values: FilterValue[]) => {
    const next = selectValues(filters ?? [], column, values);
    onChange({ filters: next, value: values.length === 0 ? null : multiple ? values : values[0]! });
    const said = choices.filter((c) => values.some((v) => same(v, c.value))).map((c) => c.label);
    onContext?.({ kind: "filter.changed", summary: values.length === 0 ? `Cleared ${label}` : `Set ${label} to ${said.join(", ") || values.join(", ")}`, subject: { label, column, values } });
  };
  // What a control holds for a choice is the choice's own value, as text (never its place in the list, which a form
  // post, a test or a screen reader's list would read as the answer). "" is "All", so an empty value has a key of its own.
  const keyOf = (one: FilterValue) => (String(one) === "" ? EMPTY : String(one));
  const valueAt = (keyed: string) => choices.find((c) => keyOf(c.value) === keyed)?.value;
  const single = chosen[0] !== undefined && choices.some((c) => same(c.value, chosen[0]!)) ? keyOf(chosen[0]) : "";
  const all = words("filter.all");
  const failed = problem?.key === key ? problem.message : undefined;
  const wantsBar = !multiple && display === "segmented" && choices.length >= (required ? 2 : 1) && choices.length <= FILTER_SEGMENTS_LIMIT;
  // A bar that is wider than its box becomes a select: in a narrow cell its last choices lay over the next control.
  // `needs` is the width the bar was when it did not fit, so it comes back once the box is that wide again. The box
  // is not the same width around a select as around a bar (a bar's box may shrink to what is in it), so `asSelect`
  // is the box's width when the select was first drawn, and the bar comes back only once the box has grown past it:
  // without that, a select's wider box read as room for the bar, the bar did not fit, and the two swapped for ever.
  const box = useRef<HTMLDivElement>(null);
  const [needs, setNeeds] = useState<{ width: number; asSelect?: number } | undefined>();
  const fitKey = choices.map((c) => c.label).join("\u0000");
  useLayoutEffect(() => setNeeds(undefined), [fitKey]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !wantsBar) return;
    const measure = () => {
      const room = el.clientWidth;
      if (room === 0) return;
      const drawn = el.querySelector<HTMLElement>(".sf-segmented");
      if (drawn && drawn.scrollWidth > room + 1) setNeeds({ width: drawn.scrollWidth });
      else if (!drawn)
        setNeeds((was) => {
          if (was === undefined) return was;
          if (was.asSelect === undefined) return { ...was, asSelect: room };
          return room > was.asSelect && room >= was.width ? undefined : was;
        });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [wantsBar, needs, fitKey]);
  const bar = wantsBar && needs === undefined;

  const note = failed && (
    <p className="sf-filter-problem" role="alert" data-error={failed}>
      {words("filter.valuesFailed", { label })}
    </p>
  );
  const root = ["sf-filter-select", className].filter(Boolean).join(" ");

  if (multiple) {
    return (
      <div className={["sf-fieldbox", root].join(" ")} data-kind="select">
        <span className="sf-fieldbox-label" aria-hidden="true">
          {label}
          {required && !statesRequired(label) && <span className="sf-fieldbox-required"> {words("form.required")}</span>}
        </span>
        <ChipGroup multiple label={label} options={choices.map((c) => ({ value: keyOf(c.value), label: c.label }))} value={chosen.map(keyOf)} onChange={(picked) => commit(picked.flatMap((one) => valueAt(one) ?? []))} />
        {note}
      </div>
    );
  }
  if (bar) {
    return (
      <div ref={box} className={["sf-fieldbox", root].join(" ")} data-kind="select">
        <span className="sf-fieldbox-label" aria-hidden="true">
          {label}
          {required && !statesRequired(label) && <span className="sf-fieldbox-required"> {words("form.required")}</span>}
        </span>
        <SegmentedControl
          label={label}
          options={[...(required ? [] : [{ value: "", label: all }]), ...choices.map((c) => ({ value: keyOf(c.value), label: c.label }))]}
          value={single}
          onChange={(picked) => commit(picked === "" ? [] : [valueAt(picked)!])}
        />
        {note}
      </div>
    );
  }
  return (
    <div ref={box} className={root}>
      <Select
        label={label}
        value={single}
        required={required}
        placeholder={required ? words("filter.choose") : undefined}
        options={[...(required ? [] : [{ value: "", label: all }]), ...choices.map((c) => ({ value: keyOf(c.value), label: c.label }))]}
        onChange={(picked) => commit(picked === "" ? [] : [valueAt(picked)!])}
      />
      {note}
    </div>
  );
}
