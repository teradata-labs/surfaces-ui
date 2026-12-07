import { useMemo, useRef } from "react";
import { type CodeFormatter, builtInFormatter } from "./format.js";
import type { CodeLanguage } from "./languageNames.js";
import type { JsonSchema } from "./jsonSchema.js";
import { loadLanguage } from "./languages.js";
import type { EditorAssist } from "./assist.js";
import { EditorFrame } from "./EditorFrame.js";
import { type EditorProblem, useCodeMirror } from "./setup.js";

export type { EditorProblem } from "./setup.js";

export interface CodeEditorProps {
  value: string;
  onChange(value: string): void;
  /** Sets highlighting, folding and completion: SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown, YAML, or plain text. Defaults to text. */
  language?: CodeLanguage;
  /** Called on Cmd/Ctrl+Enter with the selected text, or all of it when nothing is selected. */
  onRun?(code: string): void;
  /**
   * Shift+Alt+F formats the whole text. SQL and JSON have a formatter of their own; for another language pass yours
   * (Prettier in the browser, or gofmt or Black behind your own route). `false` turns formatting off.
   */
  format?: CodeFormatter | false;
  /** Marked in the text: a failed run, a linter's findings, a review. JSON is also checked as it is typed. */
  problems?: readonly EditorProblem[];
  readOnly?: boolean;
  placeholder?: string;
  /** Minimum height in px. Defaults to 120. The editor grows with its content up to `maxHeight`. */
  minHeight?: number;
  maxHeight?: number;
  /**
   * A handle on the bottom edge to drag the editor taller or shorter (arrow keys too; Enter gives it back to its
   * text). Defaults to true. A height a person gave it wins over `maxHeight`.
   */
  resizable?: boolean;
  /** Line numbers and fold markers. Defaults to true. */
  lineNumbers?: boolean;
  /** Accessible name. Defaults to "Code editor". */
  label?: string;
  className?: string;
  /**
   * Help from an agent or a service (`agentEditorAssist(backend)` in `@surfaces-ui/chat`, or your own): suggestions
   * shown greyed as you type (Tab takes one), Fix on a marked problem, and Explain. Nothing it answers is run, and
   * nothing goes into the text until a person takes it.
   */
  assist?: EditorAssist;
  /**
   * For JSON: a JSON Schema the text is written to. Keys and values are offered as you type with their types and
   * descriptions, a key's description shows on hover, and what does not fit is marked with the name probably meant.
   * `catalogEditorSchema(catalog)` in `@surfaces-ui/document` gives one for a catalog's components and pages. Keep the
   * same object between renders: a new one sets the editor up again.
   */
  schema?: JsonSchema;
}

const schemaIds = new WeakMap<object, number>();
let nextSchemaId = 0;
const schemaKey = (schema: JsonSchema | undefined) => {
  if (schema === undefined || typeof schema === "boolean") return String(schema ?? "");
  if (!schemaIds.has(schema)) schemaIds.set(schema, ++nextSchemaId);
  return String(schemaIds.get(schema));
};

const NONE: readonly EditorProblem[] = [];

/**
 * A code editor (CodeMirror 6) for many languages, each loaded only when used: highlighting in the theme's code
 * colours, completion, folding, bracket matching, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, format on
 * Shift+Alt+F (one undo takes it back), and problems marked where they are. `SqlEditor` is this with SQL's dialects
 * and a schema.
 */
export function CodeEditor(props: CodeEditorProps) {
  const { value, language = "text", readOnly = false, problems = NONE, minHeight = 120, maxHeight = 480, lineNumbers = true } = props;
  const host = useRef<HTMLDivElement>(null);
  const withSchema = language === "json" && props.schema !== undefined ? props.schema : undefined;
  const languageKey = `${language}:${schemaKey(withSchema)}`;
  const loaded = useMemo(
    () => (withSchema === undefined ? loadLanguage(language) : Promise.all([loadLanguage(language), import("./schemaSupport.js")]).then(([extension, support]) => [extension, support.jsonSchemaSupport(withSchema)])),
    [languageKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const latest = useRef(props);
  latest.current = props;
  const { assist } = useCodeMirror(host, {
    value,
    onChange: (next) => latest.current.onChange(next),
    onRun: props.onRun ? (code) => latest.current.onRun?.(code) : undefined,
    format: (code) => {
      const given = latest.current.format;
      if (given === false) throw new Error("Formatting is off here.");
      const language = latest.current.language ?? "text";
      const formatter = given ? (text: string) => given(text, language) : builtInFormatter(language);
      if (!formatter) throw new Error(`There is no formatter for ${language} here.`);
      return formatter(code);
    },
    language: loaded,
    languageKey,
    readOnly,
    problems,
    label: props.label ?? "Code editor",
    placeholder: props.placeholder,
    lineNumbers,
    assist: props.assist,
    assistContext: { language },
  });
  return <EditorFrame host={host} className={props.className} language={language} readOnly={readOnly} minHeight={minHeight} maxHeight={maxHeight} resizable={props.resizable ?? true} label={props.label ?? "Code editor"} assist={props.assist ? assist : undefined} />;
}
