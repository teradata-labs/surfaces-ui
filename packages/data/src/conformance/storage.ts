import type { StateStorage } from "../storage.js";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, runChecks, show } from "./report.js";

export interface StateStorageConformanceOptions extends RunOptions {
  /** Put before every key the checks use, so they stay clear of real state. Default `conformance:`. */
  keyPrefix?: string;
}

interface Context {
  storage: StateStorage;
  key(name: string): string;
}

const load = (ctx: Context, name: string) => calling("load", () => ctx.storage.load(ctx.key(name)));
const save = (ctx: Context, name: string, value: string) => calling("save", () => ctx.storage.save(ctx.key(name), value));

async function roundTrip(ctx: Context, name: string, value: string, what: string): Promise<void> {
  await save(ctx, name, value);
  const back = await load(ctx, name);
  if (back !== value) fail(`Saved ${what} under "${ctx.key(name)}" and loaded it again. Expected the same text back (${value.length} characters); got ${typeof back === "string" ? `${back.length} characters: ${show(back.slice(0, 80))}` : show(back)}. Values are text and come back exactly as saved.`);
}

const checks: Check<Context>[] = [
  {
    id: "storage.methods",
    title: "load and save are there",
    run(ctx) {
      if (typeof ctx.storage.load !== "function" || typeof ctx.storage.save !== "function") fail("A StateStorage has load(key) and save(key, value). Either may answer at once or with a promise.");
    },
  },
  {
    id: "storage.missing",
    title: "A key never saved loads as null or undefined, without throwing",
    async run(ctx) {
      const value = await load(ctx, `never-saved-${Date.now()}`);
      if (value !== null && value !== undefined) fail(`Loaded a key that was never saved. Expected null or undefined; got ${show(value)}. An empty string is a value: whoever reads it would try to parse it.`);
      return `Loaded ${value === null ? "null" : "undefined"}.`;
    },
  },
  {
    id: "storage.round-trip",
    title: "What is saved is what is loaded",
    async run(ctx) {
      await roundTrip(ctx, "plain", JSON.stringify({ theme: "dark", open: [1, 2, 3] }), "a small JSON text");
      return "The same text came back.";
    },
  },
  {
    id: "storage.overwrite",
    title: "Saving a key again replaces its value",
    async run(ctx) {
      await save(ctx, "twice", "first");
      await roundTrip(ctx, "twice", "second", "a second value over a first");
      return "The second value came back.";
    },
  },
  {
    id: "storage.keys-apart",
    title: "Keys are kept apart, whatever characters they hold",
    async run(ctx) {
      const names = ["a", "a/b", "a:b", "a b", "A", "a.b", "ключ"];
      for (const [i, name] of names.entries()) await save(ctx, name, `value-${i}`);
      for (const [i, name] of names.entries()) {
        const back = await load(ctx, name);
        if (back !== `value-${i}`) fail(`Saved ${names.length} keys (${names.map((n) => `"${ctx.key(n)}"`).join(", ")}), each with its own value. "${ctx.key(name)}" loaded ${show(back)}, not "value-${i}". A key is any text: do not fold case, trim it or treat "/" and ":" as separators without encoding them.`);
      }
      return `${names.length} keys, each with its own value.`;
    },
  },
  {
    id: "storage.text",
    title: "Any text survives: quotes, new lines, other scripts, an empty string, 200,000 characters",
    async run(ctx) {
      await roundTrip(ctx, "odd", `{"q":"it's \\"quoted\\"","lines":"a\\nb"}\n\ttab 日本語 🙂 é`, "text with quotes, new lines, a tab and other scripts");
      await roundTrip(ctx, "empty", "", "an empty string");
      await roundTrip(ctx, "long", "0123456789".repeat(20_000), "200,000 characters");
      return "Each came back exactly.";
    },
  },
];

/** Every check `checkStateStorage` runs, in order. */
export const stateStorageChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/** Checks a `StateStorage`: text in, the same text out, by key. It writes a handful of keys under `keyPrefix`. */
export function checkStateStorage(storage: StateStorage, options: StateStorageConformanceOptions = {}): Promise<ConformanceReport> {
  const prefix = options.keyPrefix ?? "conformance:";
  return runChecks("StateStorage", checks, { storage, key: (name) => `${prefix}${name}` }, options);
}
