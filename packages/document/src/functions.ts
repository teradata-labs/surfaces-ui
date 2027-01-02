import { z } from "zod";
import { type FunctionImpl, absolutePath, getPath, isBinding, isCall, resolve } from "./dynamic.js";
import { splitPlace, templateParts } from "./template.js";

export interface FunctionDefinition {
  description: string;
  args: z.ZodRawShape;
  returnType: "string" | "number" | "boolean" | "void";
  /** True for functions that act (open a link) instead of computing a value. */
  action?: boolean;
  implementation: FunctionImpl;
}

const number = (value: unknown) => (typeof value === "bigint" ? Number(value) : typeof value === "number" ? value : Number(value));

/** Only http(s) links may be opened from agent-written UI. */
export function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The actions that may follow an operation (`run`'s `then`). */
export const RUN_THEN: readonly string[] = ["navigate", "setValue"];

/**
 * `run`: sends the event `run` with the operation's id and its arguments resolved, and does nothing else. Whoever
 * holds the app's `Operations` takes the event (`AppView`, or `operationRunner`); with nobody to take it, it goes
 * to the host like any event. `args` and `then` are handed over as written: the arguments are resolved here with
 * nothing an action may do, so no call inside them can act, and where each was read from is kept (`fields`), so a
 * refused value can be shown beside the input it came from. `then` is passed on unrun.
 */
/** A resolved value with every `undefined` taken out: dropped from an object, `null` in a list, as JSON has it. */
function definedOnly(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : definedOnly(item)));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).map(([key, item]) => [key, definedOnly(item)]));
}

function runOperation(): FunctionImpl {
  const implementation: FunctionImpl = (args, context) => {
    const operation = args.operation;
    if (typeof operation !== "string" || operation === "") return;
    const written = args.args !== null && typeof args.args === "object" && !Array.isArray(args.args) && !isBinding(args.args) && !isCall(args.args) ? (args.args as Record<string, unknown>) : {};
    const quiet = { data: context.data, scope: context.scope, functions: context.functions };
    // An argument bound to a value that is not there is left out, not sent as `undefined`: the request must still be
    // JSON (a protobuf Struct refuses `undefined`), and the server then says the person left it out, at its field.
    const values = definedOnly(resolve(written, quiet)) as Record<string, unknown>;
    const fields: Record<string, string> = {};
    for (const [name, value] of Object.entries(written)) if (isBinding(value)) fields[name] = absolutePath(value["@path"], context.scope);
    const then = isCall(args.then) && RUN_THEN.includes(args.then["@call"]) ? args.then : undefined;
    context.act?.send("run", { operation, args: values, ...(typeof args.matching === "string" && args.matching ? { matching: args.matching } : {}), ...(Object.keys(fields).length ? { fields } : {}) }, then);
  };
  implementation.defer = ["args", "then"];
  return implementation;
}

/** Functions available to every Surfaces catalog. Names and arguments follow the A2UI basic catalog. */
export const standardFunctions: Record<string, FunctionDefinition> = {
  formatString: {
    description:
      'Builds text from a template. "${path}" is replaced by the data model value at that path. "${path|not chosen yet}" gives the words to use while there is no value there (nothing, or empty text), so a summary of a form never reads as a gap.',
    args: { value: z.string() },
    returnType: "string",
    implementation: (args, context) =>
      templateParts(String(args.value ?? ""))
        .map((part) => {
          if ("text" in part) return part.text;
          // The first bar ends the path: what follows it stands in for a value that is not there.
          const { path, fallback } = splitPlace(part.inner);
          const found = getPath(context.data, absolutePath(path.trim(), context.scope));
          return found == null || typeof found === "object" || found === "" ? fallback : String(found);
        })
        .join(""),
  },
  formatNumber: {
    description: "Formats a number with grouping and a fixed number of decimals.",
    args: { value: z.unknown(), decimals: z.number().optional(), grouping: z.boolean().optional() },
    returnType: "string",
    implementation: (args) => {
      const value = number(args.value);
      if (!Number.isFinite(value)) return "";
      const decimals = typeof args.decimals === "number" ? args.decimals : undefined;
      return new Intl.NumberFormat("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals ?? 2,
        useGrouping: args.grouping !== false,
      }).format(value);
    },
  },
  formatCurrency: {
    description: "Formats a number as money in the given ISO 4217 currency.",
    args: { value: z.unknown(), currency: z.string() },
    returnType: "string",
    implementation: (args) => {
      const value = number(args.value);
      if (!Number.isFinite(value)) return "";
      try {
        return new Intl.NumberFormat("en-US", { style: "currency", currency: String(args.currency ?? "USD") }).format(value);
      } catch {
        return String(value);
      }
    },
  },
  formatDate: {
    description: 'Formats a date or time. "format" is "date", "time" or "datetime".',
    args: { value: z.unknown(), format: z.enum(["date", "time", "datetime"]).optional() },
    returnType: "string",
    implementation: (args) => {
      const date = new Date(args.value as string | number);
      if (Number.isNaN(date.getTime())) return "";
      const format = args.format ?? "date";
      return new Intl.DateTimeFormat("en-US", {
        dateStyle: format === "time" ? undefined : "medium",
        timeStyle: format === "date" ? undefined : "short",
        timeZone: "UTC",
      }).format(date);
    },
  },
  setValue: {
    description:
      "Sets a value in the surface's data model, as an input does, with no agent and no host: the next step of a form (`/step`), a choice, a selection. `value` may be a binding, to copy one value to another place.",
    args: { path: z.string(), value: z.unknown() },
    returnType: "void",
    action: true,
    implementation: (args, context) => {
      if (typeof args.path !== "string" || args.path === "") return;
      context.act?.write(args.path, args.value);
    },
  },
  navigate: {
    description:
      "Goes to another route of the app: a path (`/orders`, `/customers/42`), or a route with a value in brackets filled from `values` (`{ \"to\": \"/orders/[id]\", \"values\": { \"id\": { \"@path\": \"/@event/key\" } } }`). In an app, `values` may also carry a value the app keeps in the address, by its name (`{ \"to\": \"/orders\", \"values\": { \"region\": { \"@path\": \"/@event/value\" } } }`), so the page it opens can read what was chosen at `/app/region`. An app's shell goes there; elsewhere it sends the `navigate` event with `to`, the path. Only a path on this app is allowed, never a web address.",
    args: { to: z.string(), values: z.record(z.string(), z.unknown()).optional() },
    returnType: "void",
    action: true,
    implementation: (args, context) => {
      const to = args.to;
      // A route of this app: one leading slash, never "//host" or a scheme.
      if (typeof to !== "string" || !/^\/(?!\/)/.test(to)) return;
      const values = args.values !== null && typeof args.values === "object" && !Array.isArray(args.values) ? (args.values as Record<string, unknown>) : undefined;
      // A route with values in brackets is filled in here, so every host is given a plain path. A value missing stops it.
      let missing = false;
      const path = to.replace(/\[([A-Za-z_][A-Za-z0-9_]*)\]/g, (_, name: string) => {
        const value = values?.[name];
        if (typeof value === "string" ? value === "" : typeof value !== "number" && typeof value !== "bigint") missing = true;
        return encodeURIComponent(String(value));
      });
      if (missing) return;
      context.act?.send("navigate", { to: path, ...(path !== to ? { route: to } : {}), ...(values ? { values } : {}) });
    },
  },
  run: {
    description:
      'Runs an operation the server defines: a record saved, a ticket closed, a row deleted. `operation` is its id, written out (never a binding). `args` are its arguments, each a value or a binding (`{ "id": { "@path": "/@route/id" } }`). `matching` is the id of a data component on the page: the operation then applies to every row its query matches. `then` is one `navigate` or `setValue` call that runs once the operation is done; in it `/@run/<this component\'s id>/result` holds what the operation answered. The server checks the arguments and who is asking, and asks the person to approve where the operation needs it. Only operations the app lists may be run.',
    args: { operation: z.string(), args: z.record(z.string(), z.unknown()).optional(), matching: z.string().optional(), then: z.unknown().optional() },
    returnType: "void",
    action: true,
    implementation: runOperation(),
  },
  scrollTo: {
    description:
      "Brings a component of this surface into view and moves focus to it, by its id, with no agent and no host: a call to action that jumps to the section that says how, or a list of contents. `id` is written out and must be a component of the surface.",
    args: { id: z.string() },
    returnType: "void",
    action: true,
    implementation: (args, context) => {
      if (typeof args.id === "string" && args.id !== "") context.act?.show?.(args.id);
    },
  },
  openUrl: {
    description: "Opens a web link in a new tab. Only http and https links are allowed.",
    args: { url: z.string() },
    returnType: "void",
    action: true,
    implementation: (args) => {
      const url = safeUrl(args.url);
      if (url && typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
    },
  },
};
