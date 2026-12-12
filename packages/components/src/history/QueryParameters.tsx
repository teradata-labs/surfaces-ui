import { type FormEvent, useId } from "react";
import { Button } from "../controls/Button.js";
import { label as text } from "../locale/locale.js";

/** What a host says about one named value of a query. All optional: a marker found in the SQL is enough. */
export interface QueryParameter {
  name: string;
  /** What a person reads beside the box. Defaults to the name with its underscores as spaces. */
  label?: string;
  /** "text" (the default), "number", "date", "datetime" or "boolean"; with `options`, a list to choose from. */
  type?: "text" | "number" | "date" | "datetime" | "boolean";
  /** The only values allowed: drawn as a select. */
  options?: { value: string; label?: string }[];
  /** May be left empty, and is then sent as null. */
  optional?: boolean;
  /** A word of help under the box. */
  help?: string;
}

export type QueryParameterValue = string | number | boolean | null;

/**
 * The named values a query asks for, in the order they first appear: `:region` and `{{ since }}`. Markers inside
 * quotes, quoted names and comments are not parameters, and `::` is a cast.
 */
export function findParameters(sql: string): string[] {
  const names: string[] = [];
  scan(sql, (name) => {
    if (!names.includes(name)) names.push(name);
    return "";
  });
  return names;
}

/** Walks the SQL outside its quotes and comments, replacing each marker with what `replace` returns. */
function scan(sql: string, replace: (name: string) => string): string {
  let out = "";
  let i = 0;
  const copyUntil = (end: string, from: number) => {
    const at = sql.indexOf(end, from);
    const stop = at < 0 ? sql.length : at + end.length;
    out += sql.slice(i, stop);
    i = stop;
  };
  while (i < sql.length) {
    const c = sql[i]!;
    const two = sql.slice(i, i + 2);
    if (c === "'" || c === '"' || c === "`") {
      // A doubled quote inside is the quote itself, and the scan goes on from the next one.
      let at = i + 1;
      while (at < sql.length && (sql[at] !== c || sql[at + 1] === c)) at += sql[at] === c ? 2 : 1;
      out += sql.slice(i, at + 1);
      i = at + 1;
    } else if (two === "--") copyUntil("\n", i);
    else if (two === "/*") copyUntil("*/", i);
    else if (two === "::") {
      out += two;
      i += 2;
    } else if (two === "{{") {
      const match = /^\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/.exec(sql.slice(i));
      if (match) {
        out += replace(match[1]!);
        i += match[0].length;
      } else {
        out += c;
        i += 1;
      }
    } else if (c === ":" && /[A-Za-z_]/.test(sql[i + 1] ?? "") && !/[A-Za-z0-9_]/.test(sql[i - 1] ?? "")) {
      const match = /^:([A-Za-z_][A-Za-z0-9_]*)/.exec(sql.slice(i))!;
      out += replace(match[1]!);
      i += match[0].length;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/**
 * The query with each named marker as a positional `?`, and the values in that order, for `ViewQuery.parameters`.
 * A value is never written into the SQL text, so nothing a person types can change the statement. `missing` names
 * the parameters with no value.
 */
export function bindParameters(sql: string, values: Record<string, QueryParameterValue | undefined>): { sql: string; values: QueryParameterValue[]; missing: string[] } {
  const bound: QueryParameterValue[] = [];
  const missing: string[] = [];
  const rewritten = scan(sql, (name) => {
    const value = values[name];
    if (value === undefined && !missing.includes(name)) missing.push(name);
    bound.push(value === undefined || value === "" ? null : value);
    return "?";
  });
  return { sql: rewritten, values: bound, missing };
}

export interface QueryParametersProps {
  /** The query. Its named markers (`:name`, `{{ name }}`) become the inputs. */
  sql: string;
  /** More about any of them: a label, a type, a list of allowed values. */
  parameters?: QueryParameter[];
  /** The values now, by name. */
  values: Record<string, QueryParameterValue | undefined>;
  onChange(values: Record<string, QueryParameterValue | undefined>): void;
  /** With it the form has a Run button, and Enter in a box runs. Given the query bound to its values. */
  onRun?(bound: ReturnType<typeof bindParameters>): void;
  /** What the Run button says. Defaults to "Run". */
  runLabel?: string;
  /** The form's name for assistive technology. Defaults to "Query parameters". */
  label?: string;
  className?: string;
}

const readable = (name: string) => {
  const words = name.replace(/_+/g, " ").trim();
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
};

/**
 * Inputs for the named values in a saved query, so a person changes a region or a date without editing SQL. The
 * inputs come from the query itself (`findParameters`), each typed and labelled by what the host says about it,
 * and nothing is drawn for a query with no parameters. Run hands back the statement with positional markers and
 * the values beside it (`bindParameters`); a required value left empty stops the run and says which.
 */
export function QueryParameters({ sql, parameters = [], values, onChange, onRun, runLabel, label, className }: QueryParametersProps) {
  const base = useId();
  const names = findParameters(sql);
  if (names.length === 0) return null;
  const about = (name: string): QueryParameter => parameters.find((parameter) => parameter.name === name) ?? { name };
  const set = (name: string, value: QueryParameterValue | undefined) => onChange({ ...values, [name]: value });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The browser has already checked the required boxes.
    onRun?.(bindParameters(sql, Object.fromEntries(names.map((name) => [name, values[name] ?? (about(name).type === "boolean" ? false : null)]))));
  };
  return (
    <form className={["sf-params", className].filter(Boolean).join(" ")} aria-label={label ?? text("params.label")} onSubmit={submit}>
      {names.map((name) => {
        const parameter = about(name);
        const id = `${base}-${name}`;
        const value = values[name];
        const words = parameter.label ?? readable(name);
        if (parameter.type === "boolean") {
          return (
            <label key={name} className="sf-params-field sf-params-check">
              <input type="checkbox" checked={value === true} onChange={(event) => set(name, event.target.checked)} />
              <span>{words}</span>
            </label>
          );
        }
        const shared = { id, className: "sf-input", required: !parameter.optional, "aria-describedby": parameter.help ? `${id}-help` : undefined };
        return (
          <div key={name} className="sf-params-field">
            <label htmlFor={id} className="sf-params-label">
              {words}
              {parameter.optional && <span className="sf-params-optional"> {text("params.optional")}</span>}
            </label>
            {parameter.options ? (
              <select {...shared} value={value === undefined || value === null ? "" : String(value)} onChange={(event) => set(name, event.target.value === "" ? undefined : event.target.value)}>
                <option value="">{text("params.choose")}</option>
                {parameter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label ?? option.value}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...shared}
                type={parameter.type === "number" ? "number" : parameter.type === "date" ? "date" : parameter.type === "datetime" ? "datetime-local" : "text"}
                step={parameter.type === "number" ? "any" : undefined}
                value={value === undefined || value === null ? "" : String(value)}
                onChange={(event) => {
                  const typed = event.target.value;
                  set(name, typed === "" ? undefined : parameter.type === "number" && Number.isFinite(Number(typed)) ? Number(typed) : typed);
                }}
              />
            )}
            {parameter.help && (
              <span id={`${id}-help`} className="sf-params-help">
                {parameter.help}
              </span>
            )}
          </div>
        );
      })}
      {onRun && (
        <Button type="submit" variant="primary" className="sf-params-run">
          {runLabel ?? text("params.run")}
        </Button>
      )}
    </form>
  );
}
