import type { Catalog, ComponentMeasures, ValidationIssue } from "./catalog.js";
import { getPath, isBinding } from "./dynamic.js";
import { MEASURES_PATH, type Plain, expandMeasures, measureDefinitions, placesOf, written } from "./measures.js";
import type { SurfaceComponent } from "./surface.js";

interface Figure {
  /** The component, and for a series its place. */
  at: string;
  label: string;
  /** What decides the number: equal keys are the same figure. */
  key: string;
  /** The same in words. */
  words: string;
}

/** The part of a query that decides which rows it holds, so another list of columns is not another figure. */
const rowsOf = (sql: string | undefined): string => {
  const flat = (sql ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const from = flat.search(/\bfrom\b/);
  return from < 0 ? flat : flat.slice(from);
};

const nameOf = (label: string): string => label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Figures that carry the same words and are worked out differently, one sentence each, for the author or the agent that
 * wrote the page: never for the reader, and never a reason to change what is drawn, since two figures may share a name
 * on purpose and say how. What it cannot see is a difference of meaning the words hide (a headline of "late" lines
 * beside a flow whose node reads "Delayed") and a value: only definitions are compared. Components that name a measure
 * are compared as what the measure says, so those agree.
 */
export function figureDisagreements(components: readonly { id: string; component: string }[], data: unknown, catalog: Pick<Catalog, "components">): string[] {
  const named = new Map<string, Figure[]>();
  for (const given of components) {
    const use = catalog.components[given.component]?.measures;
    if (!use) continue;
    const component = expandMeasures(given as never, use, data).component as unknown as Plain;
    for (const at of use.at) {
      for (const [place, target] of placesOf(component, at)) {
        const label = written(target.label, data);
        const name = label && nameOf(label);
        if (!name) continue;
        const parts: Plain = {};
        for (const field of [...use.takes, ...(use.same ?? [])].sort()) {
          const value = target[field] ?? (use.same?.includes(field) ? component[field] : undefined);
          if (value !== undefined) parts[field] = field === "sql" ? rowsOf(written(value, data)) : (written(value, data) ?? value);
        }
        for (const field of use.scope ?? []) if (component[field] !== undefined) parts[field] = component[field];
        const how = [target.aggregate, target.column ?? target.expression].filter((part) => typeof part === "string").join(" of ");
        named.set(name, [...(named.get(name) ?? []), { at: `${given.component} "${given.id}"${place ? ` series ${Number(place.split("/")[2]) + 1}` : ""}`, label, key: JSON.stringify(parts), words: how || "its own query" }]);
      }
    }
  }
  return [...named.values()].flatMap((figures) => {
    const kinds = new Map(figures.map((figure) => [figure.key, figure]).reverse() as [string, Figure][]);
    return kinds.size < 2 ? [] : [`${JSON.stringify(figures[0]!.label)} is written as ${kinds.size} different figures: ${[...kinds.values()].reverse().map((figure) => `${figure.at} (${figure.words})`).join("; ")}. A reader sees one name over different numbers. Define it once under ${MEASURES_PATH} and name it with \`measure\` in each, or give each its own label.`];
  });
}

/** A prop as the data model holds it: a binding is read, so `{ "@path": "/sql/a" }` and the text it points at are the same value. A binding to nothing stays as written. */
const resolved = (value: unknown, data: unknown): unknown => {
  if (!isBinding(value)) return value;
  return getPath(data, value["@path"]) ?? value;
};

/** A query is the same query when only its spacing, or a closing semicolon, differs. */
const queryText = (sql: string): string => sql.replace(/\s+/g, " ").trim().replace(/(\s*;)+$/, "");

/** Two ways of writing one prop say the same thing: compared as values, queries as text with the spacing ignored. */
const alike = (field: string, a: unknown, b: unknown): boolean => (field === "sql" && typeof a === "string" && typeof b === "string" ? queryText(a) === queryText(b) : JSON.stringify(a) === JSON.stringify(b));

/**
 * What is wrong in how a component names a measure beyond its being defined: a definition it writes again differently
 * (two ways of counting under one name is what a measure prevents; the same value is fine, however it is written: a
 * binding is read before the two are compared), and a chart over another query than the measure's, whose series could
 * then differ from it. Kept apart from `expandMeasures` because only an author or an agent can correct it: the
 * component is drawn with what the measure says, and a plain page draws the measure as it stands.
 */
export function measureConflicts(component: SurfaceComponent, use: ComponentMeasures | undefined, data: unknown): ValidationIssue[] {
  const defs = measureDefinitions(data);
  const issues: ValidationIssue[] = [];
  for (const at of use?.at ?? []) {
    for (const [place, target] of placesOf(component, at)) {
      const def = typeof target.measure === "string" ? defs[target.measure] : undefined;
      if (!def) continue;
      for (const field of use!.takes) {
        if (target[field] === undefined || def[field] === undefined) continue;
        if (!alike(field, resolved(target[field], data), resolved(def[field], data))) issues.push({ path: `${place}/${field}`, message: `Measure "${target.measure}" already says ${field} another way, so this is drawn as the measure says: leave ${field} out.` });
      }
      for (const field of use!.same ?? []) {
        const its = written(def[field], data);
        const own = written(component[field], data);
        if (its !== undefined && (own === undefined || !alike(field, own, its))) issues.push({ path: `/${field}`, message: `Measure "${target.measure}" has another ${field}, so this series could differ: use { "@path": "${MEASURES_PATH}/${target.measure}/${field}" }.` });
      }
    }
  }
  return issues;
}

/** Problems in how components name measures: one that is not defined, a conflict (`measureConflicts`). */
export function measureIssues(components: readonly SurfaceComponent[], data: unknown, catalog: Pick<Catalog, "components">): ValidationIssue[] {
  return components.flatMap((component) => {
    const use = catalog.components[component.component]?.measures;
    return [...expandMeasures(component, use, data).issues, ...measureConflicts(component, use, data)].map((issue) => ({ ...issue, path: `/${component.id}${issue.path}` }));
  });
}

/**
 * Says each disagreement of `figureDisagreements`, and each conflict of `measureConflicts` as a sentence that names its
 * component, once to `say`, never again for the same words in `told`: advice for the author or the agent, never for the reader.
 */
export function tellFigures(components: readonly { id: string; component: string }[], data: unknown, catalog: Pick<Catalog, "components">, told: Set<string>, say: (note: string) => void): void {
  const conflicts = components.flatMap((given) => measureConflicts(given as never, catalog.components[given.component]?.measures, data).map((issue) => `${given.component} "${given.id}" (${issue.path.replace(/^\//, "").replace(/\//g, " ")}): ${issue.message}`));
  for (const note of [...figureDisagreements(components, data, catalog), ...conflicts]) if (!told.has(note)) say(note), told.add(note);
}
