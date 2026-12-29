import { type ComponentDefinition, defineCatalog } from "@surfaces-ui/document";
import { type basicComponents, basicsCatalog } from "./basics.js";

/** The names of the forms catalog's components, in catalog order. */
export const FORM_COMPONENT_NAMES = ["Text", "Row", "Column", "Card", "Form"] as const satisfies readonly (keyof typeof basicComponents)[];

/**
 * The functions a form needs described in its prompt: `surfaceAgentPrompt(formsCatalog, { functions: FORM_FUNCTIONS })`.
 * Every function of the catalog still runs; the others are only left out of the prompt.
 */
export const FORM_FUNCTIONS = ["setValue"] as const;

/**
 * The forms catalog: a `Form` and the layout around it, the very definitions `basicsCatalog` holds (`minHeight`
 * included), so a form means the same under either. For an agent whose whole job is a form, so its prompt carries a form and not ninety analytics components.
 * Anything else it sends is refused, with the names it may use. A team that needs more adds it with `extendCatalog`.
 */
export const formsCatalog = defineCatalog({
  id: "urn:surfaces:catalog:forms:v1",
  title: "Surfaces forms",
  description: "A form that checks what a person enters and submits it, with text and layout around it. No charts, tables or queries.",
  components: Object.fromEntries(FORM_COMPONENT_NAMES.map((name) => [name, basicsCatalog.components[name]!])) as Record<(typeof FORM_COMPONENT_NAMES)[number], ComponentDefinition>,
});
