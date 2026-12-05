import { z } from "zod";
import { type FunctionImpl, absolutePath, getPath } from "./dynamic.js";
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
      "Goes to another route of the app: a path (`/orders`, `/customers/42`), or a route with a value in brackets filled from `values` (`{ \"to\": \"/orders/[id]\", \"values\": { \"id\": { \"@path\": \"/@event/key\" } } }`). An app's shell goes there; elsewhere it sends the `navigate` event with `to`, the path. Only a path on this app is allowed, never a web address.",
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
