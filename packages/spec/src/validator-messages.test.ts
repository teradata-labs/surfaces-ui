import { describe, expect, it } from "vitest";
import { type Catalog, analyticsCatalog, basicsCatalog, siteCatalog } from "./index.js";

/**
 * A refusal says what is allowed (`explain` in `@surfaces-ui/document`): every enum, literal and union that holds a
 * literal, in every catalog, is fed a wrong value in its own component's example and must name what it takes.
 */

interface Def {
  type?: string;
  entries?: Record<string, unknown>;
  values?: unknown[];
  options?: Schema[];
  innerType?: Schema;
  element?: Schema;
  shape?: Record<string, Schema>;
  valueType?: Schema;
  in?: Schema;
  getter?: () => Schema;
}
type Schema = { _zod: { def: Def } };
const def = (schema: Schema): Def => schema._zod.def;
const unwrap = (schema: Schema): Schema => {
  const found = def(schema);
  if (found.innerType && ["optional", "nullable", "default", "readonly", "catch", "nonoptional", "prefault"].includes(found.type ?? "")) return unwrap(found.innerType);
  if (found.type === "pipe" && found.in) return unwrap(found.in);
  if (found.type === "lazy" && found.getter) return unwrap(found.getter());
  return schema;
};

/** The literal values a schema allows, when it is an enum, a literal or a union holding some. */
function literalsOf(schema: Schema): unknown[] | undefined {
  const found = def(unwrap(schema));
  if (found.type === "literal") return found.values ?? [];
  if (found.type === "enum") return Object.values(found.entries ?? {});
  if (found.type === "union") {
    const all = (found.options ?? []).map((option) => literalsOf(option));
    const some = all.flatMap((one) => one ?? []);
    return some.length > 0 ? some : undefined;
  }
  return undefined;
}

interface Site {
  path: (string | number)[];
  values: unknown[];
}
function sites(schema: Schema, path: (string | number)[] = [], depth = 0): Site[] {
  if (depth > 6) return [];
  const one = unwrap(schema);
  const found = def(one);
  const own = literalsOf(one);
  const here = own ? [{ path, values: own }] : [];
  if (found.type === "object") return [...here, ...Object.entries(found.shape ?? {}).flatMap(([key, child]) => sites(child, [...path, key], depth + 1))];
  if (found.type === "array" && found.element) return [...here, ...sites(found.element, [...path, 0], depth + 1)];
  if (found.type === "record" && found.valueType) return [...here, ...sites(found.valueType, [...path, "k"], depth + 1)];
  // A union that is not all literals: its object forms are walked too, where a prop of theirs is an enum.
  if (found.type === "union") return [...here, ...(found.options ?? []).flatMap((option) => (def(unwrap(option)).type === "object" ? sites(option, path, depth + 1) : []))];
  return here;
}

function put(root: Record<string, unknown>, path: (string | number)[], value: unknown): Record<string, unknown> {
  const copy = structuredClone(root);
  let node: Record<string, unknown> | unknown[] = copy;
  path.forEach((key, index) => {
    const last = index === path.length - 1;
    const slot = node as Record<string | number, unknown>;
    if (last) slot[key] = value;
    else {
      const next = path[index + 1];
      if (slot[key] === undefined || slot[key] === null || typeof slot[key] !== "object") slot[key] = typeof next === "number" ? [] : {};
      node = slot[key] as Record<string, unknown>;
    }
  });
  return copy;
}

const WRONG = ["__not_a_choice__", 987654321];
const GENERIC = /^(Invalid input|Invalid option|Invalid input: expected)/;

function check(name: string, catalog: Catalog) {
  const definition = catalog.components[name]!;
  const checked = Object.entries(definition.props).flatMap(([prop, schema]) => sites(schema as unknown as Schema, [prop]));
  for (const site of checked) {
    const shown = site.values.map((value) => JSON.stringify(value));
    const wanted = shown.slice(0, 12);
    for (const wrong of WRONG) {
      if (site.values.includes(wrong)) continue;
      const component = put({ ...definition.example, id: "probe", component: name }, site.path, wrong);
      const found = catalog.validateComponent(component);
      const at = `/${site.path.join("/")}`;
      const mine = found.filter((issue) => issue.path === at);
      const where = `${catalog.id} ${name} ${at} = ${JSON.stringify(wrong)}`;
      expect(mine.length, `${where}: no problem at its path (${JSON.stringify(found)})`).toBeGreaterThan(0);
      for (const issue of mine) {
        // An icon's name has a refusal of its own, which names the closest ones.
        if (/^There is no icon named/.test(issue.message)) continue;
        expect(issue.message, where).not.toMatch(GENERIC);
        for (const value of wanted) expect(issue.message, where).toContain(value);
        if (shown.length > 12) expect(issue.message, where).toContain(`… (${shown.length - 12} more)`);
      }
    }
  }
  return checked.length;
}

describe("a refusal names what is allowed", () => {
  for (const catalog of [basicsCatalog, analyticsCatalog, siteCatalog]) {
    it(`every enum and literal union in ${catalog.id}`, () => {
      let total = 0;
      for (const name of Object.keys(catalog.components)) total += check(name, catalog);
      expect(total).toBeGreaterThan(5);
    });
  }

  const message = (component: Record<string, unknown>, catalog: Catalog = analyticsCatalog) => catalog.validateComponent(component).map((issue) => `${issue.path} ${issue.message}`);

  it("says the steps of the spacing scale for a gap or padding that is not one", () => {
    expect(message({ id: "c", component: "Column", children: [], gap: 0 })).toEqual(['/gap gap must be one of "none", 1, 2, 3, 4, 6, 8.']);
    expect(message({ id: "c", component: "Column", children: [], gap: 5 })[0]).toContain('"none", 1, 2, 3, 4, 6, 8');
    expect(message({ id: "c", component: "Column", children: [], gap: "4" })[0]).toContain('"none", 1, 2, 3, 4, 6, 8');
    expect(message({ id: "c", component: "Column", children: [], padding: "big" })[0]).toBe('/padding padding must be one of "none", 1, 2, 3, 4, 6, 8.');
  });

  it("names the forms of a list entry, a variant, a chart type and an aggregate", () => {
    expect(message({ id: "r", component: "Row", children: ["a"], sizes: ["wide"] })[0]).toMatch(/sizes\[0\] must be one of "hug", "fill", \{ fixed: a number from 24 to 1600 \}/);
    expect(message({ id: "t", component: "Text", text: "x", variant: "title" })[0]).toMatch(/variant must be one of "h1", "h2"/);
    expect(message({ id: "c", component: "Chart", sourceId: "s", sql: "SELECT 1", type: "donut", x: "a", y: [{ column: "b" }] })[0]).toMatch(/type must be one of "bar"/);
    expect(message({ id: "m", component: "Metric", sourceId: "s", sql: "SELECT 1", label: "x", column: "a", aggregate: "total" })[0]).toMatch(/aggregate must be one of "sum"/);
  });

  it("says what a number may be, and what is missing, and which keys are known", () => {
    expect(message({ id: "r", component: "RowList", sourceId: "s", sql: "SELECT 1", child: "c", label: "x", pageSize: 500 })).toEqual(["/pageSize pageSize must be an integer from 1 to 100."]);
    expect(message({ id: "r", component: "RowList", sourceId: "s", sql: "SELECT 1", child: "c", label: "x", pageSize: 2.5 })[0]).toBe("/pageSize pageSize must be an integer from 1 to 100.");
    expect(message({ id: "t", component: "Text" })[0]).toMatch(/^\/text Required: give text, a binding/);
    const unknown = message({ id: "t", component: "Text", text: "a", onClick: "alert(1)" })[0]!;
    expect(unknown).toMatch(/Unrecognized key: "onClick"\. This component takes: .*text/);
  });

  it("keeps the messages that were already written by hand", () => {
    expect(message({ id: "b", component: "Button", child: "l", action: { "@call": "openUrl" } })[0]).toMatch(/inside `functionCall`/);
    expect(message({ id: "i", component: "Icon", name: "hom" })[0]).toMatch(/^\/name There is no icon named "hom"/);
  });
});
