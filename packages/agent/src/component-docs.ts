import type { RunnableTool } from "./tools.js";

export interface ComponentDocsToolOptions {
  /** Every component the model may ask about: the catalog's names. */
  names: readonly string[];
  /** The documentation of the named components, as the prompt would write it (`componentDocs(catalog, names)` in `@surfaces-ui/spec`). */
  docs: (names: string[]) => string;
}

/**
 * `component_docs`: the full documentation of catalog components the system prompt only lists by name
 * (`catalogPrompt(catalog, { components })` in `@surfaces-ui/spec`). It keeps the prompt small without
 * making the model guess a component's props. Read-only, so it never asks a person. This package does not
 * depend on the catalog, so the host passes the names and how to write them.
 */
export function componentDocsTool(options: ComponentDocsToolOptions): RunnableTool {
  return {
    name: "component_docs",
    description:
      "The props, notes and an example of catalog components the system prompt lists under \"More components\". Call it before using one of them; ask for several at once.",
    inputSchema: {
      type: "object",
      properties: { names: { type: "array", items: { type: "string", enum: [...options.names] }, minItems: 1, description: "Component names, as listed." } },
      required: ["names"],
      additionalProperties: false,
    },
    run: async (input) => {
      const names = (input as { names?: unknown } | undefined)?.names;
      if (!Array.isArray(names) || names.length === 0 || !names.every((n) => typeof n === "string")) throw new Error("Name one or more components.");
      return options.docs(names as string[]);
    },
  };
}
