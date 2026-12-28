import { type Plugin, parseAst } from "vite";

// The catalog's descriptions are prose for an agent's prompt, the docs and an editor's list of components. The page
// script and the connected script have none of those readers, so their builds leave the text out: about a tenth of
// each script. The document script keeps it (its editors list components by description and its chat sends the
// prompt), so this plugin is not in vite.document.config.ts. Validation and drawing never read a description.

/** The modules that define catalogs, their envelope and their functions. Nothing else is touched. */
export const CATALOG_MODULES = /[\\/]packages[\\/](spec[\\/]dist[\\/](analytics|basics|records)|document[\\/]dist[\\/](functions|dynamic|catalog))\.js$/;

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const keyOf = (property: Node): string | undefined => {
  const key = property.key as (Node & { name?: string; value?: unknown }) | undefined;
  return key?.name ?? (typeof key?.value === "string" ? key.value : undefined);
};

/** Text written out in the source: a string, a template, or strings joined with `+`. Anything else may not be prose. */
const isText = (node: Node): boolean =>
  (node.type === "Literal" && typeof node.value === "string") ||
  node.type === "TemplateLiteral" ||
  (node.type === "BinaryExpression" && node.operator === "+" && isText(node.left as Node) && isText(node.right as Node));

/**
 * Whether an object with a `description` is a definition (a component, an event, a function, a catalog) and not
 * content: a component's `example` may hold a `description` of its own (a choice's, a rule's) that a person reads.
 */
const isDefinition = (siblings: readonly string[]): boolean =>
  siblings.length === 0 ||
  siblings.includes("props") ||
  siblings.includes("context") ||
  (siblings.includes("args") && siblings.includes("returnType")) ||
  (siblings.includes("components") && siblings.includes("id") && siblings.includes("title"));

/**
 * One catalog module with its descriptions left out: `.describe(…)` is dropped from a schema, and a definition's
 * `description` becomes "". What a schema accepts and refuses, and every message it gives, is unchanged.
 */
export function withoutDescriptions(code: string): string {
  const edits: { start: number; end: number; text: string }[] = [];
  const walk = (node: unknown, inExample: boolean): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, inExample);
      return;
    }
    if (!node || typeof node !== "object" || typeof (node as Node).type !== "string") return;
    const at = node as Node;
    if (at.type === "CallExpression") {
      const callee = at.callee as Node;
      const args = at.arguments as Node[];
      if (callee.type === "MemberExpression" && !callee.computed && (callee.property as { name?: string }).name === "describe" && args.length === 1) {
        const object = callee.object as Node;
        edits.push({ start: object.end, end: at.end, text: "" });
        walk(object, inExample);
        return;
      }
    }
    if (at.type === "ObjectExpression" && !inExample) {
      const properties = (at.properties as Node[]).filter((property) => property.type === "Property");
      const described = properties.find((property) => keyOf(property) === "description");
      if (described && isText(described.value as Node) && isDefinition(properties.map(keyOf).filter((key): key is string => key !== undefined && key !== "description"))) {
        const value = described.value as Node;
        edits.push({ start: value.start, end: value.end, text: '""' });
        for (const property of at.properties as Node[]) if (property !== described) walk(property, inExample);
        return;
      }
    }
    const example = at.type === "Property" && keyOf(at) === "example";
    for (const [key, child] of Object.entries(at)) if (key !== "type" && child && typeof child === "object") walk(child, inExample || example);
  };
  walk(parseAst(code), false);
  let out = code;
  for (const edit of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
}

export function noDescriptions(): Plugin {
  return {
    name: "surfaces-no-descriptions",
    transform(code, id) {
      return CATALOG_MODULES.test(id.split("?")[0]!) ? { code: withoutDescriptions(code), map: null } : null;
    },
  };
}
