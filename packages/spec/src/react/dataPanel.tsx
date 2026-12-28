import { Button, Checkbox, Select, Switch, TextField } from "@surfaces-ui/components";
import { type DataEdit, type DataRow, type DocumentData, type DocumentTable, FILTER_TESTS, STEP_AGGREGATES, type StepAggregate, type TableStep, addColumn, addRow, cellFromText, cellNumber, describeTableStep, pasteCells, removeColumn, removeRow, renameColumn, setRowCell, documentDataSource, editDocumentData, freshTableName, readTableFile, shapeDocumentTable, refreshDocumentData, rowColumns } from "@surfaces-ui/document";
import { useRef, useState } from "react";

/** One of the host's sources a table can be read from. */
export interface DataPanelSource {
  id: string;
  /** How a person knows it: "Warehouse (Teradata)". */
  label: string;
}

export interface DataPanelProps {
  /** The rows kept with the document. */
  data: DocumentData | undefined;
  /** Called with the data after each change. */
  onData(data: DocumentData): void;
  /** The host's sources, where it has any: a table can then be read from a query, and read again. */
  sources?: readonly DataPanelSource[];
  /** Runs a query on one of the host's sources and answers with its rows. Without it tables come from files only. */
  run?(sourceId: string, sql: string): Promise<DataRow[]>;
  /** How many of the document's charts and tables read a table. */
  readers?(table: string): number;
  /**
   * Said where no source can be read, for a host that could have one: how a person gets a database connected. Left
   * out, the panel says nothing of sources it does not have.
   */
  noSource?: string;
  /** The table shown when the panel opens. */
  defaultTable?: string;
  say?(status: { text: string; error?: boolean }): void;
}

/** The columns a list of rows has, each with whether all it holds are numbers: what a chart needs to know of a table. */
export function dataTableColumns(rows: readonly DataRow[]): { name: string; numeric?: boolean }[] {
  return rowColumns(rows).map((name) => {
    const values = rows.map((row) => row[name]).filter((value) => value !== null && value !== undefined);
    return values.length > 0 && values.every((value) => typeof value === "number") ? { name, numeric: true } : { name };
  });
}

/** A document's tables as an editor's panels need them: where each is read, its name, and its columns after its steps. */
export function dataTables(data: DocumentData | undefined): { source: string; name: string; columns: { name: string; numeric?: boolean }[] }[] {
  return Object.entries(data?.tables ?? {}).map(([name]) => ({ source: documentDataSource(data), name, columns: dataTableColumns(shapeDocumentTable(data, name).rows) }));
}

const STEP_NAMES: Record<TableStep["op"], string> = { keep: "Keep columns", drop: "Drop columns", rename: "Rename a column", filter: "Only some rows", type: "Read a column as…", compute: "Work out a column", group: "Total by…", sort: "Sort", limit: "First rows only", join: "Join another table" };
const AGGREGATE_NAMES: Record<StepAggregate, string> = { sum: "Total", avg: "Average", min: "Least", max: "Most", count: "Count of rows" };
const when = (stamp: string | undefined) => (stamp && !Number.isNaN(Date.parse(stamp)) ? new Date(stamp).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : undefined);
const shown = (value: unknown) => (value === null || value === undefined ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value));
const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** The fields for one new step, over the columns the table has once its steps so far are applied. */
function StepMaker({ columns, others, onAdd }: { columns: string[]; others: Record<string, string[]>; onAdd(step: TableStep): void }) {
  const [op, setOp] = useState<TableStep["op"]>("filter");
  const [column, setColumn] = useState("");
  const [other, setOther] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [test, setTest] = useState<string>("=");
  const [as, setAs] = useState("number");
  const [operator, setOperator] = useState("/");
  const [aggregate, setAggregate] = useState<StepAggregate>("sum");
  const [down, setDown] = useState(true);
  const [amount, setAmount] = useState("");
  const [measures, setMeasures] = useState<{ column?: string; aggregate: StepAggregate; as: string }[]>([]);
  const [joined, setJoined] = useState("");
  const [match, setMatch] = useState("");
  const [left, setLeft] = useState(false);
  const [pairs, setPairs] = useState<{ column: string; to: string }[]>([]);
  const otherNames = Object.keys(others);
  const joinTable = otherNames.includes(joined) ? joined : (otherNames[0] ?? "");
  const theirs = others[joinTable] ?? [];
  const at = columns.includes(column) ? column : (columns[0] ?? "");
  const options = columns.map((name) => ({ value: name, label: name }));
  const pickColumn = (label: string) => <Select label={label} value={at} onChange={setColumn} options={options} />;
  const checks = (
    <div className="sf-data-checks" role="group" aria-label="Columns">
      {columns.map((name) => (
        <Checkbox key={name} label={name} checked={picked.includes(name)} onChange={(on) => setPicked((now) => (on ? [...now, name] : now.filter((each) => each !== name)))} />
      ))}
    </div>
  );
  // Its column of the same name where it has one, since that is the usual match.
  const matched = theirs.includes(match) ? match : theirs.includes(at) ? at : (theirs[0] ?? "");
  const measure = () => ({ ...(aggregate === "count" ? {} : { column: at }), aggregate, as: text.trim() || (aggregate === "count" ? "rows" : at) });
  const made = (): TableStep | string => {
    const chosen = columns.filter((name) => picked.includes(name));
    const number = cellNumber(text);
    switch (op) {
      case "keep":
      case "drop":
        return chosen.length > 0 ? { op, columns: chosen } : "Tick at least one column.";
      case "rename":
        return text.trim() ? { op, from: at, to: text.trim() } : "Give the new name.";
      case "filter":
        return test === "empty" || test === "not empty" ? { op, column: at, is: test } : text.trim() === "" ? "Give the value to compare with." : { op, column: at, is: test as "=", value: number ?? text.trim() };
      case "type":
        return { op, column: at, as: as as "number" };
      case "compute": {
        const right = columns.includes(other) ? other : cellNumber(amount);
        return !text.trim() ? "Name the new column." : right === undefined ? "Pick the other column, or give a number." : { op, as: text.trim(), left: at, operator: operator as "/", right };
      }
      case "group":
        // What is in the fields counts too, unless it is one already set aside.
        return { op, by: chosen, measures: [...measures, measure()].filter((each, index, all) => all.findIndex((other) => other.as === each.as) === index) };
      case "sort":
        return { op, column: at, ...(down ? { descending: true } : {}) };
      case "limit":
        return number !== undefined && number >= 1 ? { op, rows: Math.floor(number) } : "Give how many rows to keep.";
      case "join": {
        if (!joinTable) return "The document has no other table to join. Add one first.";
        if (!at || !matched) return "Pick the column of each table to match on.";
        const on = [...pairs, { column: at, to: matched }].filter((each, index, all) => all.findIndex((other) => other.column === each.column && other.to === each.to) === index);
        return { op, table: joinTable, on, ...(left ? { how: "left" as const } : {}) };
      }
    }
  };
  const [problem, setProblem] = useState("");
  return (
    <fieldset className="sf-deck-editor-parts">
      <legend>Add a step</legend>
      <Select
        label="What it does"
        value={op}
        onChange={(next) => {
          setOp(next as TableStep["op"]);
          setText("");
          setPicked([]);
          setMeasures([]);
          setPairs([]);
          setProblem("");
        }}
        options={(Object.keys(STEP_NAMES) as TableStep["op"][]).map((value) => ({ value, label: STEP_NAMES[value] }))}
      />
      {op === "keep" || op === "drop" ? checks : null}
      {op === "rename" ? (
        <>
          {pickColumn("Column")}
          <TextField label="New name" value={text} onChange={setText} />
        </>
      ) : null}
      {op === "filter" ? (
        <>
          {pickColumn("Column")}
          <Select label="Is" value={test} onChange={setTest} options={FILTER_TESTS.map((value) => ({ value, label: value }))} />
          {test === "empty" || test === "not empty" ? null : <TextField label="Value" value={text} onChange={setText} />}
        </>
      ) : null}
      {op === "type" ? (
        <>
          {pickColumn("Column")}
          <Select
            label="As"
            value={as}
            onChange={setAs}
            options={[
              { value: "number", label: 'Numbers ("1,204.50", "32%")' },
              { value: "date", label: "Dates" },
              { value: "text", label: "Text" },
            ]}
          />
        </>
      ) : null}
      {op === "compute" ? (
        <>
          <TextField label="New column" value={text} onChange={setText} />
          {pickColumn("Is")}
          <Select label="Operation" value={operator} onChange={setOperator} options={["+", "-", "*", "/"].map((value) => ({ value, label: { "+": "plus", "-": "minus", "*": "times", "/": "divided by" }[value]! }))} />
          <Select label="This column" value={columns.includes(other) ? other : ""} onChange={setOther} options={[{ value: "", label: "A number instead" }, ...options]} />
          {columns.includes(other) ? null : <TextField label="Or this number" inputMode="decimal" value={amount} onChange={setAmount} />}
        </>
      ) : null}
      {op === "group" ? (
        <>
          <p className="sf-deck-editor-hint">One row for each value of the ticked columns. Tick none for one row of totals.</p>
          {checks}
          <Select label="With the" value={aggregate} onChange={(next) => setAggregate(next as StepAggregate)} options={STEP_AGGREGATES.map((value) => ({ value, label: AGGREGATE_NAMES[value] }))} />
          {aggregate === "count" ? null : pickColumn("Of")}
          <TextField label="Called" help="Left empty, the column's own name." value={text} onChange={setText} />
          <div className="sf-deck-editor-row">
            <Button
              size="sm"
              onClick={() => {
                setMeasures((now) => [...now, measure()]);
                setText("");
              }}
            >
              And another
            </Button>
          </div>
          {measures.length > 0 ? <p className="sf-deck-editor-hint">So far: {measures.map((each) => `${AGGREGATE_NAMES[each.aggregate].toLowerCase()}${each.column ? ` of ${each.column}` : ""} as ${each.as}`).join("; ")}.</p> : null}
        </>
      ) : null}
      {op === "sort" ? (
        <>
          {pickColumn("By")}
          <Switch label="Largest first" checked={down} onChange={setDown} />
        </>
      ) : null}
      {op === "limit" ? <TextField label="How many rows" inputMode="numeric" value={text} onChange={setText} /> : null}
      {op === "join" ? (
        otherNames.length === 0 ? (
          <p className="sf-deck-editor-hint">The document has no other table to join. Add one first.</p>
        ) : (
          <>
            <p className="sf-deck-editor-hint">Adds the other table's columns to each row, where the two columns below hold the same value.</p>
            <Select
              label="Table"
              value={joinTable}
              onChange={(next) => {
                setJoined(next);
                setPairs([]);
              }}
              options={otherNames.map((value) => ({ value, label: value }))}
            />
            {pickColumn("This table's")}
            <Select label={`Matches, in ${joinTable},`} value={matched} onChange={setMatch} options={theirs.map((value) => ({ value, label: value }))} />
            <div className="sf-deck-editor-row">
              <Button size="sm" disabled={!at || !matched} onClick={() => setPairs((now) => [...now, { column: at, to: matched }])}>
                And another column
              </Button>
            </div>
            {pairs.length > 0 ? <p className="sf-deck-editor-hint">So far: {pairs.map((each) => `${each.column} = ${each.to}`).join(" and ")}.</p> : null}
            <Switch label="Keep rows with no match" checked={left} onChange={setLeft} />
          </>
        )
      ) : null}
      <div className="sf-deck-editor-row">
        <Button
          size="sm"
          variant="primary"
          disabled={columns.length === 0}
          onClick={() => {
            const step = made();
            if (typeof step === "string") return setProblem(step);
            setProblem("");
            setText("");
            setPicked([]);
            setMeasures([]);
            setPairs([]);
            onAdd(step);
          }}
        >
          Add the step
        </Button>
      </div>
      {problem ? (
        <p className="sf-deck-editor-refused" role="alert" data-error="">
          {problem}
        </p>
      ) : null}
    </fieldset>
  );
}

/** How many rows the grid draws: a table can hold far more than a panel can show, and the rest are still kept. */
const GRID_ROWS = 200;

/**
 * A table's own rows as a grid to type in: a cell, a column's name, a new row or column. A block copied from a
 * spreadsheet is pasted from the cell in hand on, and pasted into a column's name it brings its headings too. A
 * change is made when a cell is left, so a word typed is one step to take back, not one a letter.
 */
function RowsGrid({ rows, onRows, say }: { rows: readonly DataRow[]; onRows(rows: DataRow[], done: string): void; say(status: { text: string; error?: boolean }): void }) {
  const columns = rowColumns(rows);
  const paste = (text: string, row: number, column: string, headings: boolean) => {
    try {
      const pasted = pasteCells(rows, row, column, text, { headings });
      onRows(pasted.rows, `Pasted ${count(pasted.cells, "cell")}.`);
    } catch (error) {
      say({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };
  /** A cell to type in. Keyed by what it holds, so a change from elsewhere (Undo, a paste) is shown. */
  const cell = (label: string, held: string, numeric: boolean, leave: (text: string) => void, pasted: (text: string) => void) => (
    <input
      key={held}
      className="sf-data-grid-cell"
      aria-label={label}
      defaultValue={held}
      data-numeric={numeric ? "" : undefined}
      onBlur={(event) => {
        if (event.target.value !== held) leave(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.currentTarget.value = held;
          event.currentTarget.blur();
        }
        // The keys are the cell's own: an arrow moves the caret, not the slide.
        event.stopPropagation();
      }}
      onPaste={(event) => {
        const text = event.clipboardData.getData("text/plain");
        // A single value is pasted as typing is; a block of cells fills the grid from here.
        if (!/[\t\n]/.test(text.trim())) return;
        event.preventDefault();
        pasted(text);
      }}
    />
  );
  return (
    <fieldset className="sf-deck-editor-parts">
      <legend>Rows</legend>
      <div className="sf-data-grid">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {cell(`Name of column ${column}`, column, false, (to) => {
                    const next = renameColumn(rows, column, to);
                    if (rowColumns(next).includes(to.trim())) onRows(next, `Renamed ${column} to ${to.trim()}.`);
                    else say({ text: to.trim() ? `There is already a column "${to.trim()}".` : "A column needs a name.", error: true });
                  }, (text) => paste(text, 0, column, true))}
                  <button type="button" className="sf-data-grid-remove" aria-label={`Remove column ${column}`} disabled={columns.length <= 1} onClick={() => onRows(removeColumn(rows, column), `Removed column ${column}.`)}>
                    ×
                  </button>
                </th>
              ))}
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, GRID_ROWS).map((row, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id of their own here.
              <tr key={at}>
                {columns.map((column) => (
                  <td key={column}>{cell(`${column}, row ${at + 1}`, row[column] === null || row[column] === undefined ? "" : String(row[column]), typeof row[column] === "number", (text) => onRows(setRowCell(rows, at, column, cellFromText(text)), `Changed ${column} in row ${at + 1}.`), (text) => paste(text, at, column, false))}</td>
                ))}
                <td>
                  <button type="button" className="sf-data-grid-remove" aria-label={`Remove row ${at + 1}`} onClick={() => onRows(removeRow(rows, at), `Removed row ${at + 1}.`)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sf-deck-editor-row">
        <Button size="sm" onClick={() => onRows(addRow(rows), "Added a row.")}>
          Add a row
        </Button>
        <Button size="sm" onClick={() => onRows(addColumn(rows).rows, "Added a column.")}>
          Add a column
        </Button>
      </div>
      <p className="sf-deck-editor-hint">
        {rows.length > GRID_ROWS ? `The first ${GRID_ROWS} of ${rows.length.toLocaleString()} rows; the rest are kept. ` : ""}
        Type in a cell, or paste cells copied from a spreadsheet: into a cell to fill from there, into a column's name to bring the headings too.
      </p>
    </fieldset>
  );
}

/**
 * The rows a document keeps, for a person to manage: its tables, where each came from, and the steps that shape
 * each. A table comes from a file a person gives (CSV, TSV or JSON) or from a query on one of the host's sources;
 * either way the document keeps a copy, stamped with when it was read, so it shows the same numbers wherever it
 * goes. Refresh reads a table again from its query; giving the file again renews one that came from a file. The
 * steps stay and shape the new rows. Every change is a `DataEdit`, so a person's change and an agent's are one path.
 */
export function DataPanel({ data, onData, sources = [], run, readers, noSource, defaultTable, say }: DataPanelProps) {
  const names = Object.keys(data?.tables ?? {});
  const [picked, setPicked] = useState<string | undefined>(defaultTable);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; error?: boolean }>();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ source: string; sql: string; name: string }>({ source: "", sql: "", name: "" });
  const [rename, setRename] = useState<{ of: string; to: string }>();
  const [origin, setOrigin] = useState<{ of: string; source: string; sql: string }>();
  const file = useRef<HTMLInputElement>(null);
  /** The table a chosen file replaces; none for a new table. */
  const into = useRef<string | undefined>(undefined);
  const name = picked && data?.tables[picked] ? picked : names[0];
  const table = name ? data!.tables[name] : undefined;
  const tell = (status: { text: string; error?: boolean }) => {
    setNote(status);
    say?.(status);
  };
  const apply = (edits: DataEdit[], done: string) => {
    const result = editDocumentData(data, edits);
    if (result.issues.length > 0) {
      tell({ text: result.issues[0]!.message, error: true });
      return false;
    }
    onData(result.data);
    tell({ text: done });
    return true;
  };
  const canRead = Boolean(run) && sources.length > 0;
  const sourceName = (id: string) => sources.find((source) => source.id === id)?.label ?? id;

  const take = async (given: File) => {
    try {
      const rows = readTableFile(given.name, await given.text());
      const now = new Date().toISOString();
      const replaced = into.current && data?.tables[into.current] ? into.current : undefined;
      const made = replaced ?? freshTableName(data, given.name);
      // A table renewed from a file keeps its steps; it no longer comes from a query.
      const kept: DocumentTable = replaced ? { rows, asOf: now, file: { name: given.name }, ...(data!.tables[replaced]!.steps ? { steps: data!.tables[replaced]!.steps } : {}) } : { rows, asOf: now, file: { name: given.name } };
      if (apply([{ op: "table", name: made, table: kept }], `${replaced ? "Renewed" : "Added"} ${made} from ${given.name}: ${count(rows.length, "row")}.`)) setPicked(made);
    } catch (error) {
      tell({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };
  const read = async (to: string, from: { sourceId: string; sql: string }, fresh: boolean) => {
    if (!run) return;
    setBusy(to);
    const base: DocumentData = fresh ? { ...(data ?? { tables: {} }), tables: { ...data?.tables, [to]: { rows: [], from } } } : editDocumentData(data, [{ op: "origin", name: to, from }]).data;
    const result = await refreshDocumentData(base, run, new Date(), [to]);
    setBusy("");
    const failed = result.kept.find((each) => each.table === to);
    if (failed) return tell({ text: `${sourceName(from.sourceId)} could not be read: ${failed.why}`, error: true });
    const checked = editDocumentData(data, [{ op: "table", name: to, table: result.data.tables[to]! }]);
    if (checked.issues.length > 0) return tell({ text: checked.issues[0]!.message, error: true });
    onData(checked.data);
    setPicked(to);
    setAdding(false);
    setOrigin(undefined);
    tell({ text: `Read ${to} from ${sourceName(from.sourceId)}: ${count(result.data.tables[to]!.rows.length, "row")}.` });
  };
  const refresh = async (only?: string[]) => {
    if (!run || !data) return;
    setBusy(only?.[0] ?? "all");
    const result = await refreshDocumentData(data, run, new Date(), only);
    setBusy("");
    if (result.refreshed.length > 0) onData(result.data);
    const failed = result.kept.filter((each) => data.tables[each.table]?.from);
    tell(failed.length > 0 ? { text: `${failed.map((each) => `${each.table}: ${each.why}`).join(" ")} The rows it had are kept.`, error: true } : { text: result.refreshed.length > 0 ? `Read again: ${result.refreshed.join(", ")}.` : "No table here comes from a query." });
  };

  const shaped = table && name ? shapeDocumentTable(data, name) : undefined;
  // The other tables a join can name, each with its columns after its own steps.
  const others = Object.fromEntries(names.filter((each) => each !== name).map((each) => [each, rowColumns(shapeDocumentTable(data, each).rows)]));
  const columns = shaped ? rowColumns(shaped.rows.length > 0 ? shaped.rows : (table?.rows ?? [])) : [];
  const steps = table?.steps ?? [];
  const setSteps = (next: TableStep[], done: string) => apply([{ op: "steps", name: name!, steps: next }], done);
  const used = name && readers ? readers(name) : 0;
  // With no table chosen `name` is undefined, and so is a draft nobody has started: equal, and still no draft.
  const from = origin && origin.of === name ? origin : { of: name ?? "", source: table?.from?.sourceId ?? "", sql: table?.from?.sql ?? "" };
  const newName = rename && rename.of === name ? rename.to : (name ?? "");

  return (
    <div className="sf-deck-editor-fields sf-data-panel">
      <input
        ref={file}
        type="file"
        accept=".csv,.tsv,.txt,.json,text/csv,application/json"
        hidden
        aria-label="A file of rows"
        onChange={(event) => {
          const given = event.target.files?.[0];
          event.target.value = "";
          if (given) void take(given);
        }}
      />
      <div className="sf-deck-editor-row">
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            into.current = undefined;
            file.current?.click();
          }}
        >
          Upload a file
        </Button>
        <Button
          size="sm"
          onClick={() => {
            const made = freshTableName(data, "table");
            const empty = { column_1: null, column_2: null };
            if (apply([{ op: "table", name: made, table: { rows: [empty, { ...empty }, { ...empty }], asOf: new Date().toISOString() } }], `Added ${made}, empty: type in it, or paste into a column's name.`)) setPicked(made);
          }}
        >
          New table
        </Button>
        {canRead ? (
          <Button
            size="sm"
            onClick={() => {
              setDraft({ source: sources[0]!.id, sql: "", name: "" });
              setAdding(!adding);
            }}
          >
            From a source
          </Button>
        ) : null}
        {run && names.some((each) => data!.tables[each]!.from) ? (
          <Button size="sm" disabled={busy !== ""} onClick={() => void refresh()}>
            {busy === "all" ? "Reading…" : "Refresh all"}
          </Button>
        ) : null}
      </div>
      <p className="sf-deck-editor-hint">The document keeps a copy of each table, so it shows the same numbers wherever it is opened. Upload CSV, TSV or JSON, or start a table and paste from a spreadsheet.</p>
      {!canRead && noSource ? (
        <fieldset className="sf-deck-editor-parts">
          <legend>From a database</legend>
          <p className="sf-deck-editor-hint">{noSource}</p>
        </fieldset>
      ) : null}
      {adding && canRead ? (
        <fieldset className="sf-deck-editor-parts">
          <legend>A table from a source</legend>
          <Select label="Source" value={draft.source} onChange={(source) => setDraft({ ...draft, source })} options={sources.map((source) => ({ value: source.id, label: source.label }))} />
          <TextField label="Query" rows={3} help="A query in the source's own language, or, for a source with no query tool, what you want in plain words. Total and filter here where the table is large: the document keeps what is answered." value={draft.sql} onChange={(sql) => setDraft({ ...draft, sql })} />
          <TextField label="Call it" help="Letters, digits and _." value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
          <div className="sf-deck-editor-row">
            <Button size="sm" variant="primary" disabled={busy !== "" || !draft.sql.trim()} onClick={() => void read(draft.name.trim() || freshTableName(data, /from\s+"?([A-Za-z_]\w*)"?\s*;?\s*$/i.exec(draft.sql)?.[1] ?? "table"), { sourceId: draft.source, sql: draft.sql.trim() }, true)}>
              {busy ? "Reading…" : "Read it"}
            </Button>
          </div>
        </fieldset>
      ) : null}
      {names.length > 0 ? (
        <div className="sf-deck-editor-list">
          <ol>
            {names.map((each, at) => {
              const one = data!.tables[each]!;
              return (
                <li key={each} data-current={each === name ? "" : undefined}>
                  <button type="button" className="sf-deck-editor-pick" aria-current={each === name ? "true" : undefined} onClick={() => setPicked(each)}>
                    <span>{at + 1}</span>
                    <span>{each}</span>
                    <small>{one.from ? sourceName(one.from.sourceId) : one.file ? one.file.name : "Saved rows"}</small>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <p className="sf-deck-editor-hint">No tables yet. Upload a file to chart it.</p>
      )}
      <p className="sf-deck-editor-refused" role="status" data-error={note?.error ? "" : undefined}>
        {note?.text ?? ""}
      </p>
      {table && name && shaped ? (
        <>
          <fieldset className="sf-deck-editor-parts">
            <legend>Table: {name}</legend>
            <p className="sf-deck-editor-hint">
              {table.from ? `From ${sourceName(table.from.sourceId)}.` : table.file ? `From the file ${table.file.name}.` : "Rows saved with the document."} {when(table.asOf) ? `Read ${when(table.asOf)}.` : ""} {count(table.rows.length, "row")} read{steps.length > 0 ? `, ${shaped.rows.length.toLocaleString()} after its steps` : ""}. {readers ? (used > 0 ? `${used === 1 ? "1 chart or table in the document reads" : `${used} charts or tables in the document read`} it.` : "Nothing in the document reads it yet.") : ""}
            </p>
            {used > 0 ? null : (
              <>
                <TextField label="Name" help="Letters, digits and _. What a chart's query calls it." value={newName} onChange={(to) => setRename({ of: name, to })} />
                {newName !== name ? (
                  <div className="sf-deck-editor-row">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (apply([{ op: "rename", name, to: newName.trim() }], `Renamed to ${newName.trim()}.`)) {
                          setPicked(newName.trim());
                          setRename(undefined);
                        }
                      }}
                    >
                      Rename
                    </Button>
                  </div>
                ) : null}
              </>
            )}
            {canRead ? (
              <>
                <Select label="Read from" value={from.source} onChange={(source) => setOrigin({ ...from, of: name, source })} options={[{ value: "", label: table.file ? `The file ${table.file.name}` : "Saved rows only" }, ...sources.map((source) => ({ value: source.id, label: source.label }))]} />
                {from.source ? <TextField label="Query" rows={3} value={from.sql} onChange={(sql) => setOrigin({ ...from, of: name, sql })} /> : null}
              </>
            ) : table.from ? (
              <p className="sf-deck-editor-hint">This app has no source to read it again from. Its query: {table.from.sql}</p>
            ) : null}
            <div className="sf-deck-editor-row">
              {canRead && from.source && from.sql.trim() ? (
                <Button size="sm" variant={from.source !== table.from?.sourceId || from.sql.trim() !== table.from?.sql ? "primary" : "default"} disabled={busy !== ""} onClick={() => void read(name, { sourceId: from.source, sql: from.sql.trim() }, false)}>
                  {busy === name ? "Reading…" : from.source !== table.from?.sourceId || from.sql.trim() !== table.from?.sql ? "Read from here" : "Refresh"}
                </Button>
              ) : null}
              <Button
                size="sm"
                onClick={() => {
                  into.current = name;
                  file.current?.click();
                }}
              >
                {table.file ? "Give the file again" : "Replace with a file"}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={used > 0}
                title={used > 0 ? "A chart or table reads it. Remove or repoint that first." : undefined}
                onClick={() => {
                  if (apply([{ op: "remove", name }], `Removed ${name}.`)) setPicked(undefined);
                }}
              >
                Remove
              </Button>
            </div>
          </fieldset>
          {/* Typed in, a table is its own: its rows are no longer what its query or file gave. */}
          <RowsGrid rows={table.rows} say={tell} onRows={(rows, done) => apply([{ op: "table", name: name!, table: { ...table, rows } }], table.from ? `${done} Reading it again from its source would put the source's rows back.` : done)} />
          <fieldset className="sf-deck-editor-parts">
            <legend>Steps</legend>
            {steps.length === 0 ? <p className="sf-deck-editor-hint">None: the rows are shown as they were read. Steps shape them, in order, and stay when the table is read again.</p> : null}
            <ol className="sf-data-steps">
              {steps.map((step, at) => {
                const problem = shaped.problems.find((each) => each.step === at);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a step has no id; its place is what names it.
                  <li key={at} data-problem={problem ? "" : undefined}>
                    <span>{describeTableStep(step)}</span>
                    <span className="sf-deck-editor-row">
                      <Button size="sm" aria-label={`Move step ${at + 1} earlier`} disabled={at === 0} onClick={() => setSteps([...steps.slice(0, at - 1), step, steps[at - 1]!, ...steps.slice(at + 1)], "Moved the step.")}>
                        Earlier
                      </Button>
                      <Button size="sm" aria-label={`Remove step ${at + 1}`} onClick={() => setSteps(steps.filter((_, each) => each !== at), "Removed the step.")}>
                        Remove
                      </Button>
                    </span>
                    {problem ? <small role="alert">{problem.message} It is passed over.</small> : null}
                  </li>
                );
              })}
            </ol>
          </fieldset>
          <StepMaker key={`${name}:${steps.length}`} columns={columns} others={others} onAdd={(step) => setSteps([...steps, step], `Added: ${describeTableStep(step)}.`)} />
          <fieldset className="sf-deck-editor-parts">
            <legend>What is read</legend>
            <div className="sf-data-preview">
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shaped.rows.slice(0, 6).map((row, at) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id of their own here.
                    <tr key={at}>
                      {columns.map((column) => (
                        <td key={column} data-numeric={typeof row[column] === "number" ? "" : undefined}>
                          {shown(row[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="sf-deck-editor-hint">{shaped.rows.length > 6 ? `The first 6 of ${shaped.rows.length.toLocaleString()} rows.` : count(shaped.rows.length, "row")}</p>
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
