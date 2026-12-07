// Stands in for @surfaces-ui/components' SqlEditor, CodeEditor and formatters in
// the page bundle: a plain text box with the same props, so the bundle leaves
// out CodeMirror (about a third of its size) and sql-formatter, and a page that
// shows an editor still works, without highlighting, completion or formatting.
import type { KeyboardEvent } from "react";

export type SqlEditorDialect = "standard" | "duckdb" | "postgres" | "teradata";

export interface SqlEditorError {
  message: string;
  line?: number;
  column?: number;
}

export interface SqlEditorProps {
  value: string;
  onChange(value: string): void;
  onRun?(sql: string): void;
  dialect?: SqlEditorDialect;
  schema?: Record<string, readonly unknown[]>;
  problems?: readonly { message: string }[];
  format?: unknown;
  readOnly?: boolean;
  error?: SqlEditorError;
  placeholder?: string;
  minHeight?: number;
  maxHeight?: number;
  label?: string;
  className?: string;
}

export function SqlEditor(props: SqlEditorProps) {
  return <PlainEditor {...props} label={props.label ?? "SQL editor"} />;
}

export interface CodeEditorProps extends Omit<SqlEditorProps, "dialect" | "schema" | "error"> {
  language?: string;
  lineNumbers?: boolean;
}

export function CodeEditor(props: CodeEditorProps) {
  return <PlainEditor {...props} label={props.label ?? "Code editor"} />;
}

const NOT_HERE = "Formatting is not in the page script.";
export async function formatSql(_code: string): Promise<string> {
  throw new Error(NOT_HERE);
}
export function formatJson(code: string): string {
  return code.trim() ? `${JSON.stringify(JSON.parse(code), null, 2)}\n` : code;
}

function PlainEditor({ value, onChange, onRun, readOnly, error, problems, placeholder, minHeight = 120, maxHeight, label, className }: CodeEditorProps & { error?: SqlEditorError }) {
  const shown = [...(error ? [error] : []), ...(problems ?? [])];
  const run = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!onRun || event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    const box = event.currentTarget;
    onRun(box.selectionStart !== box.selectionEnd ? box.value.slice(box.selectionStart, box.selectionEnd) : box.value);
  };
  return (
    <div className={["sf-sql-editor", className].filter(Boolean).join(" ")}>
      <textarea
        className="sf-input"
        aria-label={label}
        aria-invalid={shown.length ? true : undefined}
        spellCheck={false}
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={run}
        style={{ width: "100%", minHeight, maxHeight, fontFamily: "var(--sf-font-mono)", resize: "vertical" }}
      />
      {shown.map((problem, at) => (
        <p key={at} className="sf-sql-editor-error" role="alert">
          {problem.message}
        </p>
      ))}
    </div>
  );
}

/** Pages have no autocomplete, so there is nothing to load. */
export function useSqlSchema(_sourceId: string, _options?: unknown): Record<string, string[]> {
  return {};
}
