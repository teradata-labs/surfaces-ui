import type { ComponentMeasures, ValidationIssue } from "./catalog.js";
import { getPath } from "./dynamic.js";
import type { SurfaceComponent } from "./surface.js";

/** Where a surface or page keeps the figures it defines once: `/measures/<id>`. */
export const MEASURES_PATH = "/measures";

/** What a figure is called and how it is written: a component may say these in its own words, and takes the rest from the measure. */
const SHOWN = ["label", "format", "currency"];

export type Plain = Record<string, unknown>;
export const isPlain = (value: unknown): value is Plain => value !== null && typeof value === "object" && !Array.isArray(value);

/** The measures a data model defines: each an object under `/measures`. */
export function measureDefinitions(data: unknown): Record<string, Plain> {
  const given = getPath(data, MEASURES_PATH);
  return isPlain(given) ? Object.fromEntries(Object.entries(given).filter(([, one]) => isPlain(one))) as Record<string, Plain> : {};
}

/** A prop as text, reading a binding from the data: what a query's source and SQL are when they are shared. */
export function written(value: unknown, data: unknown): string | undefined {
  const found = isPlain(value) && typeof value["@path"] === "string" ? getPath(data, value["@path"]) : value;
  return typeof found === "string" ? found : undefined;
}

/** The objects of a component that may name a measure, each with its place: the component itself (`""`) or each entry of a list (`"y/*"`). */
export function placesOf(component: Plain, at: string): [string, Plain][] {
  const list = at === "" ? undefined : (component[at.slice(0, -2)] as unknown);
  return at === "" ? [["", component]] : Array.isArray(list) ? list.flatMap((entry, i): [string, Plain][] => (isPlain(entry) ? [[`/${at.slice(0, -2)}/${i}`, entry]] : [])) : [];
}

/**
 * A component with each `measure` it names filled in from the data model's `/measures`: what is counted (`takes`) is the
 * measure's, one the component writes again differently being reported, not drawn (`measureConflicts`), and what it is called
 * and how it is written (`label`, `format`, `currency`) from the component when it says so. The result has no `measure`; a component that names none comes back as it is. A measure that is not
 * defined is the one problem reported here, and the component is left as it was.
 */
export function expandMeasures(component: SurfaceComponent, use: ComponentMeasures | undefined, data: unknown): { component: SurfaceComponent; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const defs = measureDefinitions(data);
  const fill = (target: Plain, place: string): Plain => {
    const id = target.measure;
    if (id === undefined) return target;
    const def = defs[String(id)];
    if (!def) {
      issues.push({ path: `${place}/measure`, message: `No measure ${JSON.stringify(id)} under ${MEASURES_PATH}. Defined: ${Object.keys(defs).join(", ") || "none"}.` });
      return target;
    }
    const { measure: _, ...own } = target;
    // What is counted is the measure's, whatever the component wrote (`measureConflicts` says so to the author), so the
    // figure is the same wherever it is named; a component that says what the measure leaves open keeps it.
    const counted = Object.fromEntries(use!.takes.filter((field) => def[field] !== undefined).map((field) => [field, def[field]]));
    return { ...Object.fromEntries(SHOWN.filter((field) => def[field] !== undefined).map((field) => [field, def[field]])), ...own, ...counted };
  };
  let out: Plain = component;
  for (const at of use?.at ?? []) {
    if (at === "") out = fill(out, "");
    else if (Array.isArray(out[at.slice(0, -2)])) out = { ...out, [at.slice(0, -2)]: (out[at.slice(0, -2)] as unknown[]).map((entry, i) => (isPlain(entry) ? fill(entry, `/${at.slice(0, -2)}/${i}`) : entry)) };
  }
  return { component: out as SurfaceComponent, issues };
}
