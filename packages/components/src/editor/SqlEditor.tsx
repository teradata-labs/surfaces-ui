import type { Completion } from "@codemirror/autocomplete";
import type { DataSource } from "@surfaces-ui/data";
import { useMemo, useRef, useEffect, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { type CodeFormatter, formatSql } from "./format.js";
import type { EditorAssist } from "./assist.js";
import { EditorFrame } from "./EditorFrame.js";
import { SQL_FUNCTIONS } from "./sqlFunctions.js";
import { type EditorProblem, useCodeMirror } from "./setup.js";
import { SQL_DIALECTS, type SqlEditorDialect, sqlLanguage } from "./sqlDialects.js";

export type { SqlEditorDialect } from "./sqlDialects.js";

export interface SqlEditorError {
  message: string;
  /** 1-based position in the text; 0 or missing marks the whole first line. */
  line?: number;
  column?: number;
}

/** A column for completion: its name, and what is shown beside it and under it. */
export interface SqlColumn {
  name: string;
  /** The engine's type, shown beside the name ("DECIMAL(18,2)"). */
  type?: string;
  /** Shown under the list when the column is chosen in it. */
  description?: string;
}

/** Tables and their columns, by table name: names alone, or with types and descriptions. */
export type SqlSchema = Record<string, readonly (string | SqlColumn)[]>;

export interface SqlEditorProps {
  value: string;
  onChange(value: string): void;
  /** Called on Cmd/Ctrl+Enter with the selected text, or all of it when nothing is selected. */
  onRun?(sql: string): void;
  dialect?: SqlEditorDialect;
  /** Tables and their columns, for autocomplete. See `useSqlSchema`. */
  schema?: SqlSchema;
  readOnly?: boolean;
  /** Marks a problem in the text, e.g. from a failed query. */
  error?: SqlEditorError;
  /** More problems to mark, such as a check run as the text is typed. */
  problems?: readonly EditorProblem[];
  /**
   * Shift+Alt+F lays the SQL out, one clause to a line, keywords in capitals, in the dialect's rules where
   * sql-formatter has them (Teradata is laid out as standard SQL). Pass your own, or `false` for none.
   */
  format?: CodeFormatter | false;
  placeholder?: string;
  /** Minimum height in px. Defaults to 120. The editor grows with its content up to `maxHeight`. */
  minHeight?: number;
  maxHeight?: number;
  /**
   * A handle on the bottom edge to drag the editor taller or shorter (arrow keys too; Enter gives it back to its
   * text). Defaults to true. A height a person gave it wins over `maxHeight`.
   */
  resizable?: boolean;
  /** Accessible name. Defaults to "SQL editor". */
  label?: string;
  className?: string;
  /**
   * Help from an agent or a service (`agentEditorAssist(backend)` in `@surfaces-ui/chat`, or your own): suggestions
   * shown greyed as you type (Tab takes one), Fix on a marked problem, and Explain. Nothing it answers is run, and
   * nothing goes into the text until a person takes it.
   */
  assist?: EditorAssist;
}

const NONE: readonly EditorProblem[] = [];

/** The schema as completion: each column with its type beside it and its description under the list. */
function namespaceOf(schema: SqlSchema | undefined) {
  if (!schema) return undefined;
  return Object.fromEntries(
    Object.entries(schema).map(([table, columns]) => [
      table,
      columns.map((column): Completion | string => (typeof column === "string" ? column : { label: column.name, type: "property", ...(column.type ? { detail: column.type } : {}), ...(column.description ? { info: column.description } : {}) })),
    ]),
  );
}

/** The schema's names alone, for an assist: tables and columns, never types or descriptions. */
function namesOf(schema: SqlSchema | undefined): Record<string, string[]> | undefined {
  if (!schema) return undefined;
  return Object.fromEntries(Object.entries(schema).map(([table, columns]) => [table, columns.map((column) => (typeof column === "string" ? column : column.name))]));
}

/**
 * A SQL editor (CodeMirror 6): the dialect's words highlighted and completed (Teradata's and DuckDB's own included),
 * the schema's tables and columns completed with their types, run on Cmd/Ctrl+Enter, formatted on Shift+Alt+F, search
 * and replace on Cmd/Ctrl+F, and a failed query's error marked where it is. Dropping a table or column dragged from
 * SchemaExplorer inserts its name. The same editor as `CodeEditor`.
 */
export function SqlEditor(props: SqlEditorProps) {
  const { value, dialect = "standard", schema, readOnly = false, error, problems = NONE, minHeight = 120, maxHeight = 480 } = props;
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const schemaKey = JSON.stringify(schema ?? {});
  const language = useMemo(() => sqlLanguage(SQL_DIALECTS[dialect], namespaceOf(schema), SQL_FUNCTIONS[dialect]), [dialect, schemaKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const marked = useMemo(() => (error ? [{ message: error.message, line: error.line, column: error.column }, ...problems] : problems), [error?.message, error?.line, error?.column, problems]); // eslint-disable-line react-hooks/exhaustive-deps
  const { assist } = useCodeMirror(host, {
    value,
    onChange: (next) => latest.current.onChange(next),
    onRun: (text) => latest.current.onRun?.(text),
    format: (text) => {
      const given = latest.current.format;
      if (given === false) throw new Error("Formatting is off here.");
      return given ? given(text, "sql") : formatSql(text, latest.current.dialect ?? "standard");
    },
    language,
    languageKey: `${dialect}:${schemaKey}`,
    readOnly,
    problems: marked,
    label: props.label ?? "SQL editor",
    placeholder: props.placeholder,
    lineNumbers: true,
    assist: props.assist,
    assistContext: { language: "sql", dialect, tables: namesOf(schema) },
  });
  return <EditorFrame host={host} className={props.className} language={"sql"} readOnly={readOnly} minHeight={minHeight} maxHeight={maxHeight} resizable={props.resizable ?? true} label={props.label ?? "SQL editor"} assist={props.assist ? assist : undefined} />;
}

/**
 * Loads table and column names from a source for the editor's completion. With `details`, each column comes with its
 * type and its comment, which the editor shows beside it and under the list. Describes at most `maxTables` tables so
 * very large catalogs stay cheap.
 */
export function useSqlSchema(sourceId: string, options?: { dataSource?: DataSource; maxTables?: number; details?: false }): Record<string, string[]>;
export function useSqlSchema(sourceId: string, options: { dataSource?: DataSource; maxTables?: number; details: true }): Record<string, SqlColumn[]>;
export function useSqlSchema(sourceId: string, options: { dataSource?: DataSource; maxTables?: number; details?: boolean } = {}): SqlSchema {
  const dataSource = useDataSource(options.dataSource);
  const maxTables = options.maxTables ?? 50;
  const details = options.details === true;
  const [schema, setSchema] = useState<SqlSchema>({});
  useEffect(() => {
    let current = true;
    (async () => {
      const { tables } = await dataSource.listTables({ sourceId });
      const names = tables.map((t) => t.ref?.table ?? "").filter(Boolean);
      const described = await Promise.all(
        names.slice(0, maxTables).map(async (table) => {
          const detail = await dataSource.describeTable({ sourceId, ref: { table } }).catch(() => undefined);
          const columns = detail?.table?.columns ?? [];
          return [table, details ? columns.map((c) => ({ name: c.name, ...(c.nativeType ? { type: c.nativeType } : {}), ...(c.comment ? { description: c.comment } : {}) })) : columns.map((c) => c.name)] as const;
        }),
      );
      if (current) setSchema({ ...Object.fromEntries(names.map((n) => [n, [] as string[]])), ...Object.fromEntries(described) });
    })().catch(() => {});
    return () => {
      current = false;
    };
  }, [dataSource, sourceId, maxTables, details]);
  return schema;
}
