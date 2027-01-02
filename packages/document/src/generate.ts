import { z } from "zod";
import { builtInThemes, CHART_TONES, CHROMES, DISPLAY_FACES } from "@surfaces-ui/tokens";
import { type Catalog, eventJsonSchema } from "./catalog.js";
import { A2UI_VERSION } from "./dynamic.js";
import { toElements, toJsonRender, toMarkup } from "./markup.js";
import type { SurfaceComponent } from "./surface.js";

const jsonSchema = (schema: z.ZodType) => {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  return rest;
};

/** The catalog as an A2UI catalog document (JSON Schema), for clients and agents that negotiate catalogs. */
export function catalogJson(catalog: Catalog): Record<string, unknown> {
  const names = Object.keys(catalog.components);
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: catalog.id,
    protocolVersion: A2UI_VERSION,
    title: catalog.title,
    description: catalog.description,
    catalogId: catalog.id,
    components: Object.fromEntries(
      names.map((name) => {
        const definition = catalog.components[name]!;
        return [name, { description: definition.description, ...jsonSchema(catalog.schema(name)!), ...(definition.events
          ? { "x-events": Object.fromEntries(Object.entries(definition.events).map(([trigger, event]) => [trigger, { description: event.description, context: eventJsonSchema(event) }])) }
          : {}) }];
      }),
    ),
    functions: Object.fromEntries(
      Object.entries(catalog.functions).map(([name, fn]) => [
        name,
        {
          description: fn.description,
          type: "object",
          properties: { "@call": { const: name }, args: jsonSchema(z.object(fn.args)) },
          required: ["@call", "args"],
          returnType: fn.returnType,
        },
      ]),
    ),
    $defs: {
      anyComponent: { oneOf: names.map((name) => ({ $ref: `#/components/${name}` })) },
      anyFunction: { oneOf: Object.keys(catalog.functions).map((name) => ({ $ref: `#/functions/${name}` })) },
    },
  };
}

/** What a JSON box holds: one component, a page's list of components, or a whole page document. */
export type CatalogEditorShape = "component" | "components" | "page";

/**
 * The JSON Schema a JSON editor checks and completes against (`CodeEditor`'s `schema`): one of the catalog's
 * components, a list of them, or a page document (`PageDocument`) whose components come from the catalog. A
 * component's props, their types and descriptions, and the names of the components are the catalog's own, so the
 * editor offers and checks what the renderer draws. Make it once per catalog and keep it: it is large.
 */
export function catalogEditorSchema(catalog: Catalog, shape: CatalogEditorShape = "page"): Record<string, unknown> {
  const { $schema, $id: _id, protocolVersion: _v, catalogId: _c, title: _t, description: _d, ...rest } = catalogJson(catalog);
  const component = { $ref: "#/$defs/anyComponent" };
  const components = { type: "array", description: 'The components, flat; the first has the ID "root" and containers name their children by ID.', items: component };
  if (shape === "component") return { $schema, ...rest, ...component };
  if (shape === "components") return { $schema, ...rest, ...components };
  return {
    $schema,
    ...rest,
    type: "object",
    properties: {
      id: { type: "string", minLength: 1, description: "The page's ID, unique in its app." },
      title: { type: "string", description: "What the page is called, in its tab and its app's navigation." },
      description: { type: "string" },
      catalogId: { type: "string", const: catalog.id, description: "The catalog its components come from." },
      a2ui: { type: "string", description: "The A2UI version its components are written in." },
      components,
      data: { description: 'Values the components bind to with { "@path": … }.' },
      theme: { type: "object", description: "How the page looks: a preset, mode, accent, radius, font, density, display (a named face for headings and figures), chrome (panes, rules or outlines), dataFace (body or display), chartTone (full, muted or ink), chart colours." },
      record: { type: "object", description: "The one record this page is about, read once for every component on it." },
    },
    required: ["id", "title", "catalogId", "components"],
  };
}

type Shape = Record<string, unknown>;
const isShape = (value: unknown): value is Shape => value !== null && typeof value === "object" && !Array.isArray(value);
const keyText = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));

/**
 * A JSON Schema written as a model reads a type: `array of { column: string, desc?: boolean }`,
 * `"a" | "b"`, `string | binding | call`. A binding and a function call are named, not spelled out, since the
 * rules say once how each is written. Past `depth` levels an object or a list is named and not opened.
 */
export function shapeText(shape: unknown, depth = 3): string {
  if (!isShape(shape)) return "any";
  // A list of names too long to repeat in every prop is named, and said in full once.
  if (typeof shape["x-shape"] === "string") return shape["x-shape"];
  if (Array.isArray(shape.enum)) return shape.enum.map((value) => JSON.stringify(value)).join(" | ");
  if (Object.hasOwn(shape, "const")) return JSON.stringify(shape.const);
  const forms = (shape.anyOf ?? shape.oneOf) as unknown[] | undefined;
  if (Array.isArray(forms)) return [...new Set(forms.map((form) => shapeText(form, depth)))].join(" | ");
  const properties = isShape(shape.properties) ? shape.properties : undefined;
  if (properties && Object.hasOwn(properties, "@path")) return "binding";
  if (properties && Object.hasOwn(properties, "@call")) return "call";
  if (shape.type === "array") {
    const items = shapeText(shape.items, depth - 1);
    const several = isShape(shape.items) && (Array.isArray(shape.items.enum) || Array.isArray(shape.items.anyOf ?? shape.items.oneOf)) && items.includes(" | ");
    return depth <= 0 || items === "any" ? "array" : `array of ${several ? `(${items})` : items}`;
  }
  if (shape.type === "object" || properties) {
    if (depth <= 0) return "object";
    if (properties && Object.keys(properties).length > 0) {
      const required = new Set(Array.isArray(shape.required) ? (shape.required as string[]) : []);
      return `{ ${Object.entries(properties).map(([key, value]) => `${keyText(key)}${required.has(key) ? "" : "?"}: ${shapeText(value, depth - 1)}`).join(", ")} }`;
    }
    const values = isShape(shape.additionalProperties) ? shapeText(shape.additionalProperties, depth - 1) : "any";
    return values === "any" ? "object" : `{ [name]: ${values} }`;
  }
  // A number's limits, so a model does not have to be refused to learn them: "integer, 160 to 1200".
  if (shape.type === "integer" || shape.type === "number") {
    const least = typeof shape.minimum === "number" ? shape.minimum : undefined;
    const most = typeof shape.maximum === "number" ? shape.maximum : undefined;
    // An integer with no limit of its own is written with the safe-integer bounds; those are not limits to state.
    const real = (value: number | undefined) => (value !== undefined && Math.abs(value) < Number.MAX_SAFE_INTEGER ? value : undefined);
    const [low, high] = [real(least), real(most)];
    return `${shape.type}${low !== undefined && high !== undefined ? `, ${low} to ${high}` : low !== undefined ? `, ${low} or more` : high !== undefined ? `, ${high} or less` : ""}`;
  }
  return typeof shape.type === "string" ? shape.type : "any";
}

/** One prop as the prompt writes it: its name and its whole line. */
interface PropEntry {
  prop: string;
  line: string;
  required: boolean;
}

function propEntries(catalog: Catalog, name: string): PropEntry[] {
  const schema = jsonSchema(catalog.schema(name)!) as { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {})
    // `visibleWhen` is the same on every component, so the rules say it once.
    .filter(([prop]) => prop !== "id" && prop !== "component" && prop !== "visibleWhen" && !prop.startsWith("@"))
    .map(([prop, shape]) => ({ prop, required: required.has(prop), line: `- \`${prop}\`${required.has(prop) ? "" : " (optional)"}: ${shapeText(shape)}${typeof shape.description === "string" ? ` — ${shape.description}` : ""}` }));
}

function propLines(catalog: Catalog, name: string): string[] {
  return propEntries(catalog, name).map((entry) => entry.line);
}

/** The names behind a prop that the prompt only samples (`x-shape`), in full: for a person, or an agent that asks about the one component. */
function fullLists(catalog: Catalog, name: string): string[] {
  const { properties } = jsonSchema(catalog.schema(name)!) as { properties?: Record<string, Record<string, unknown>> };
  return Object.entries(properties ?? {}).flatMap(([prop, shape]) =>
    typeof shape["x-shape"] === "string" && Array.isArray(shape.enum) ? [`## Every \`${prop}\``, "", shape.enum.map((value) => `\`${String(value)}\``).join(", "), ""] : [],
  );
}

/** One function as the prompt lists it: its arguments with their types, what it returns, and how a control runs it. */
function functionLine(name: string, fn: Catalog["functions"][string]): string {
  const args = shapeText(jsonSchema(z.object(fn.args)), 2);
  const example = Object.fromEntries(Object.keys(fn.args).map((key) => [key, "…"]));
  return `- \`${name}\`, args \`${args}\` → ${fn.returnType}: ${fn.description}${fn.action ? ` It acts, so it is run from a control's \`action\`: \`${JSON.stringify({ functionCall: { "@call": name, args: example } })}\`.` : ""}`;
}

function eventLines(catalog: Catalog, name: string): string[] {
  const events = catalog.components[name]?.events;
  if (!events) return [];
  return Object.entries(events).map(([trigger, event]) => {
    const context = Object.entries(event.context ?? {}).map(([key, type]) => `\`${key}\` (${type.description ?? "a value"})`);
    return `- **${trigger}**: ${event.description}${context.length ? ` Adds ${context.join(", ")}.` : ""}`;
  });
}

/**
 * Reference documentation for each component, as Markdown keyed by component name. `markup` names the JSX elements
 * the examples are written with (`analyticsMarkup` by default, `siteMarkup` for the site catalog).
 */
export function catalogDocs(catalog: Catalog, options: { markup?: string } = {}): Record<string, string> {
  const markup = options.markup ?? "analyticsMarkup";
  return Object.fromEntries(
    Object.entries(catalog.components).map(([name, definition]) => [
      name,
      [
        `# ${name}`,
        "",
        definition.description,
        "",
        "## Props",
        "",
        ...propLines(catalog, name),
        "",
        ...(definition.events ? ["## Events", "", "Sent through the component's `action`; the event name is the one in the action.", "", ...eventLines(catalog, name), ""] : []),
        ...fullLists(catalog, name),
        "## Example",
        "",
        "The same component written four ways. Each draws the same surface.",
        "",
        `As JSX, with \`${markup}\` from \`@surfaces-ui/spec/react\`:`,
        "",
        "```tsx",
        toMarkup([definition.example as SurfaceComponent], { root: String(definition.example.id) }),
        "```",
        "",
        "As an agent sends it (one component of an A2UI `updateComponents` message):",
        "",
        "```json",
        JSON.stringify(definition.example, null, 2),
        "```",
        "",
        "As a json-render spec, which `fromJsonRender` converts:",
        "",
        "```json",
        JSON.stringify(toJsonRender([definition.example as SurfaceComponent], { root: String(definition.example.id) }), null, 2),
        "```",
        "",
        "As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:",
        "",
        "```html",
        toElements([definition.example as SurfaceComponent], { root: String(definition.example.id) }),
        "```",
        "",
      ].join("\n"),
    ]),
  );
}

/**
 * Instructions that teach an agent to produce UI with this catalog. Generated
 * from the catalog, so it cannot drift from what the renderer accepts.
 */
export interface CatalogPromptOptions {
  /**
   * The components written out in full. Every other component in the catalog is listed with one line, for the agent
   * to read with the `component_docs` tool (`componentDocsTool` in `@surfaces-ui/agent`, over `componentDocs`) before
   * it uses one. Leave it out to write out every component. What the agent sends is still checked against the whole
   * catalog, so a component left out of the prompt can still be drawn.
   */
  components?: readonly string[];
  /**
   * Say a prop line once when several of the components written in full have exactly the same one (`minHeight`,
   * `action`, `filters`...): in a "Shared props" section before the components, each of which then names it on a
   * `Needs:` (required) or `Also takes:` line. On by default; `false` writes every prop in every component, for a
   * document each section of which must stand alone.
   */
  sharedProps?: boolean;
  /**
   * The events somebody receives where the UI is drawn, as `validatePage`'s `events` says it to the validator. `[]` is
   * a page drawn once with no agent behind it: the prompt then says a control must run a function, since one that only
   * sends an event would do nothing and is refused. A host that handles some events itself names them. Left out, the
   * prompt is for an agent that is listening (a surface in a chat), as it always was.
   */
  events?: readonly string[];
  /**
   * The functions described. Leave it out to describe every function the catalog has. For a small catalog whose
   * components use few of them (a form needs `setValue` at most), naming those keeps the prompt short. A name the
   * catalog does not have is ignored. A call is still checked against every function of the catalog, so one left out
   * of the prompt still runs.
   */
  functions?: readonly string[];
}

/** The fewest components that must have the same line for it to be said once. */
const SHARED_PROP_MINIMUM = 3;
/** The shortest line worth saying once: a shorter one costs a reader a lookup and saves almost nothing. */
const SHARED_PROP_MIN_LENGTH = 60;

/**
 * The prop lines said once for the components written in full: a line that is exactly the same (name, whether it is
 * optional, type and description) in at least three of them, when saying it once and naming it where it applies is
 * shorter. A prop name whose line differs between components has one line shared, the commonest (the first
 * written, on a tie); the other components keep theirs. Keyed by prop name, in the order each first appears.
 */
function sharedPropLines(catalog: Catalog, written: readonly string[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const name of written) {
    for (const { prop, line } of propEntries(catalog, name)) {
      const variants = counts.get(prop) ?? new Map<string, number>();
      variants.set(line, (variants.get(line) ?? 0) + 1);
      counts.set(prop, variants);
    }
  }
  const shared = new Map<string, string>();
  for (const [prop, variants] of counts) {
    let best: [string, number] | undefined;
    for (const entry of variants) if (!best || entry[1] > best[1]) best = entry;
    if (!best || best[1] < SHARED_PROP_MINIMUM || best[0].length < SHARED_PROP_MIN_LENGTH) continue;
    const [line, count] = best;
    // Written once, plus a name where each uses it, against the line in each.
    if ((line.length + 1) * (count - 1) > count * (prop.length + 4)) shared.set(prop, line);
  }
  return shared;
}

/** One component as the prompt writes it: what it is, its props, the events it sends and an example. */
function componentSection(catalog: Catalog, name: string, shared: ReadonlyMap<string, string> = new Map()): string[] {
  const definition = catalog.components[name]!;
  const entries = propEntries(catalog, name);
  const isShared = (entry: PropEntry) => shared.get(entry.prop) === entry.line;
  const named = (required: boolean) => entries.filter((entry) => isShared(entry) && entry.required === required).map((entry) => `\`${entry.prop}\``);
  const needs = named(true);
  const may = named(false);
  return [
    `### ${name}`,
    definition.description,
    ...entries.filter((entry) => !isShared(entry)).map((entry) => entry.line),
    ...(needs.length > 0 ? [`Needs: ${needs.join(", ")} (shared props).`] : []),
    ...(may.length > 0 ? [`Also takes: ${may.join(", ")} (shared props).`] : []),
    ...(definition.events ? ["Sends:", ...eventLines(catalog, name)] : []),
    `Example: \`${JSON.stringify(definition.example)}\``,
    "",
  ];
}

/** The first sentence of a description, for the one-line index of components left out of a prompt. */
function firstSentence(text: string): string {
  const end = text.search(/\.(\s|$)/);
  const sentence = end === -1 ? text : text.slice(0, end + 1);
  return sentence.length > 180 ? `${sentence.slice(0, 177)}…` : sentence;
}

/** Most components one call to `component_docs` returns, so one call cannot pull the whole catalog back in. */
export const COMPONENT_DOCS_LIMIT = 8;

/**
 * The full documentation of the named components, as the prompt writes it: what the `component_docs` tool returns.
 * A name the catalog does not have is said so, with the names it does have.
 */
export function componentDocs(catalog: Catalog, names: readonly string[]): string {
  const asked = [...new Set(names)];
  const known = asked.filter((name) => Object.hasOwn(catalog.components, name)).slice(0, COMPONENT_DOCS_LIMIT);
  const unknown = asked.filter((name) => !Object.hasOwn(catalog.components, name));
  const over = asked.filter((name) => Object.hasOwn(catalog.components, name)).length - known.length;
  return [
    ...known.flatMap((name) => componentSection(catalog, name)),
    ...(unknown.length > 0 ? [`Not in the catalog: ${unknown.join(", ")}. Components: ${Object.keys(catalog.components).join(", ")}.`] : []),
    ...(over > 0 ? [`Only ${COMPONENT_DOCS_LIMIT} components are returned at a time; ask again for the other ${over}.`] : []),
  ]
    .join("\n")
    .trim();
}

/** True when the catalog has the component: a rule about one it lacks is left out of the prompt. */
const has = (catalog: Catalog, name: string) => Object.hasOwn(catalog.components, name);
/** True when any component of the catalog takes the prop. */
const componentTakes = (catalog: Catalog, name: string, prop: string) => Object.hasOwn(catalog.components[name]?.props ?? {}, prop);
const takes = (catalog: Catalog, prop: string) => Object.values(catalog.components).some((definition) => Object.hasOwn(definition.props, prop));

/** The surface the prompt ends on: a Column and a Text where the catalog has them, else its own first component. */
function sampleComponents(catalog: Catalog): { components: Record<string, unknown>[]; dataModel: Record<string, unknown>; change: { path: string; value: unknown } } {
  if (has(catalog, "Column") && has(catalog, "Text")) {
    return {
      components: [
        { id: "root", component: "Column", children: ["title"] },
        { id: "title", component: "Text", text: { "@path": "/title" }, variant: "h2" },
      ],
      dataModel: { title: "Hello" },
      change: { path: "/title", value: "Hello again" },
    };
  }
  const [name, definition] = Object.entries(catalog.components)[0] ?? [];
  return {
    components: name && definition ? [{ ...definition.example, id: "root", component: name }] : [],
    dataModel: { title: "Hello" },
    change: { path: "/title", value: "Hello again" },
  };
}

/** True when the catalog's chart takes a measure that is a calculation over summarised terms. */
const measuresCalculate = (catalog: Catalog) => {
  const y = catalog.components.Chart?.props.y;
  return y !== undefined && JSON.stringify(jsonSchema(y as z.ZodType)).includes('"expression"');
};

/** The figure components that can be drawn large, as the prompt names them; empty when the catalog has none. */
const leadFigure = (catalog: Catalog) => ["Metric", "Stat"].filter((name) => componentTakes(catalog, name, "size")).map((name) => `\`${name}\``).join(" or ");

const choices = (values: readonly string[]) => values.map((value) => `"${value}"`).join(", ");

/**
 * How a surface that is a page of its own should look: a theme chosen for the subject, and headings that say
 * something. The theme's choices are read from the theme contract. Written only to a catalog that has `Masthead` and
 * `SectionHead`, which is one that draws whole pages.
 */
function lookSection(catalog: Catalog): string[] {
  // A catalog with nothing to open a page with (a form's) draws parts of a conversation, and its prompt stays short.
  if (!has(catalog, "Masthead") || !has(catalog, "SectionHead")) return [];
  return [
    "## The look",
    "",
    "When a surface is a page of its own (a report, a dashboard, a landing page), decide how it should look before you choose its components. The subject is the brief: a ferry season does not look like a fraud queue. A short answer inside a conversation needs none of this: set no theme there, and it takes the host's.",
    "",
    `- **Give the page a theme of its own**, in \`surfaces_theme\`: a built-in theme by name, with any of its parts changed for the subject, as \`{ "preset": …, "accent": …, "display": …, "chrome": …, "chartTone": … }\`. \`preset\` is one of ${builtInThemes.map((theme) => theme.name).join(", ")}. \`accent\` is one hex colour that belongs to the subject. \`display\` is the face of headings and headline figures: ${choices(DISPLAY_FACES)}. \`chrome\` draws figures, cards and tables as filled boxes, with lines alone or with a hairline: ${choices(CHROMES)}. \`chartTone\` sets the chart colours beside the accent: ${choices(CHART_TONES)}, a quiet one only where no chart has more than four series. Choose each for this subject and this reader, and say to yourself why: a night shift's control board, a finance committee's quarterly and a festival's programme share none of them. A colour that could not be read is moved for you. When the request or the host names a theme or a house style, use that and change nothing in it.`,
    `- **Open the page with a \`Masthead\` and each part of it with a \`SectionHead\`**, a dashboard as much as a report${has(catalog, "Hero") && has(catalog, "Section") ? ". A page that introduces or sells something opens with a \`Hero\` and sets its parts in \`Section\`s instead, and takes the theme the same way" : ""}${has(catalog, "Footer") ? ". A page people arrive at from outside ends with a \`Footer\`: where to go next, and a note" : ""}. The title says what the page found or is for ("Orders held through the autumn"), not the name of its data ("Retail orders"). A section's heading says what its charts are about, and its caption how to read them.`,
    ...(has(catalog, "FilterSelect") ? ['- **Let a filter show its choices.** A `FilterSelect` with up to six choices is a bar with `display: "segmented"`, and one that takes several is chips with `multiple`; a dropdown is for a long list.'] : []),
    ...(has(catalog, "Card") ? ["- **A `Card` sets one thing apart.** Do not put every figure and chart in one: when everything is boxed, nothing stands out. Let a section's heading and the space around it do the grouping."] : []),
    ...(has(catalog, "Callout") || leadFigure(catalog)
      ? [
          `- **Lead with the one finding.** Near the top, before the detail, set the number the page is about where it cannot be missed${has(catalog, "Callout") ? ': a `Callout` with its `figure` and a sentence saying what it means' : ""}${leadFigure(catalog) ? `${has(catalog, "Callout") ? ", or" : ":"} a ${leadFigure(catalog)} with \`size: "lead"\`` : ""}. One or two on a page; the rest of the figures stay their ordinary size.`,
        ]
      : []),
    ...(has(catalog, "BarList")
      ? ["- **A page that argues from numbers shows them.** Where the text compares amounts (causes, plans, regions), draw them as a `BarList` with the one that matters highlighted, in place of a row of cards each holding a number."]
      : []),
    ...(componentTakes(catalog, "Grid", "widths")
      ? ["- **Not every row is equal halves.** Give the chart that carries the argument the wider column and set the figures or a note beside it: a `Grid` with `widths: [2, 1]`. A question list, or cards, in two columns where the page is wide."]
      : []),
    ...(has(catalog, "Figure")
      ? ["- **In a report, a chart or table sits in a `Figure`**, with a caption that says what to see in it and the source of its numbers. The text can then point at it by number."]
      : []),
    "- **Say a number once.** The figure a page leads with is not repeated in the row of figures under it.",
    "- **Write like a person who has read the data.** A chart's title is what it shows, and the words under a heading say what to look at. Leave out any sentence that describes the page itself.",
    "",
  ];
}

export function catalogPrompt(catalog: Catalog, options: CatalogPromptOptions = {}): string {
  const written = options.components ? Object.keys(catalog.components).filter((name) => options.components!.includes(name)) : Object.keys(catalog.components);
  const listed = Object.keys(catalog.components).filter((name) => !written.includes(name));
  const shared = options.sharedProps === false ? new Map<string, string>() : sharedPropLines(catalog, written);
  const shown = sampleComponents(catalog);
  const described = Object.entries(catalog.functions).filter(([name]) => !options.functions || options.functions.includes(name));
  // With no function described, a rule must not send the reader to a section that is not there.
  const actionRule = described.some(([, fn]) => fn.action)
    ? `- A control's \`action\` is one of two things: \`{ "event": { "name": "…", "context": { … } } }\` sends an event back to you, and \`{ "functionCall": { "@call": "name", "args": { … } } }\` runs a function that acts (see Functions). A bare \`{ "@call": … }\` is not an action.${described.some(([name]) => name === "setValue") ? " Use `setValue` for what the surface can do alone (the next step of a form, a choice) and an event for what needs you." : ""}`
    : '- A control\'s `action` is `{ "event": { "name": "…", "context": { … } } }`, which sends an event back to you.';
  const sample = [
    { version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: catalog.id, components: shown.components, dataModel: shown.dataModel } },
    { version: A2UI_VERSION, updateDataModel: { surfaceId: "main", ...shown.change } },
  ];
  return [
    `# Building UI with the ${catalog.title} catalog`,
    "",
    `You describe UI as A2UI ${A2UI_VERSION} messages, one JSON object per message. The client draws them with its own components; you never write HTML or code.`,
    "",
    "## Messages",
    "",
    `1. \`createSurface\` — start a surface, once: \`{ surfaceId, catalogId: "${catalog.id}" }\`, optionally with \`sendDataModel\`, \`metadata\` (below), and the surface's first \`components\` and \`dataModel\`. Sending it again for a surface that exists is an error.`,
    "2. `updateComponents` — add or replace components. Components are a flat list; parents name children by `id`. Exactly one component must have `id: \"root\"`.",
    "3. `updateDataModel` — set data at a path (`/a/b`). `value` is required; `null` removes what is there. Omit `path` to replace everything.",
    "4. `deleteSurface` — remove a surface.",
    "",
    "A new surface is one `createSurface` holding its components and data. After that, send only what changes: `updateComponents` with just the components you add or change (a parent whose `children` changed counts), and `updateDataModel` at the path that changed. Never send a whole surface again to change part of it.",
    "",
    `Every message has \`"version": "${A2UI_VERSION}"\`.`,
    "",
    "## Rules",
    "",
    "- Use only the components and props listed below. Unknown components or props are rejected.",
    "- Any prop that accepts a binding can be a literal or `{ \"@path\": \"/data/path\" }`. Put values that change in the data model and bind to them.",
    "- Inside a repeated child (`children: { componentId, path }`), relative paths such as `{ \"@path\": \"name\" }` read from the current item.",
    "- In the props below, `binding` is `{ \"@path\": \"/data/path\" }` and `call` is a function call, `{ \"@call\": \"name\", \"args\": { … } }`, which works out a value.",
    // An agent that is listening gets the rule as it always was; a page nobody listens to is told a control must run a function.
    ...(options.events === undefined || !described.some(([, fn]) => fn.action)
      ? [actionRule]
      : [
          `- A control's \`action\` is one of two things: \`{ "event": { "name": "…", "context": { … } } }\` sends an event, and \`{ "functionCall": { "@call": "name", "args": { … } } }\` runs a function that acts (see Functions). A bare \`{ "@call": … }\` is not an action. ${
            options.events.length === 0
              ? "This page is drawn once and nobody receives its events: a control that only sends an event would do nothing when pressed, and is refused."
              : `The only events received here are ${options.events.map((name) => `"${name}"`).join(", ")}; a control that sends any other would do nothing when pressed, and is refused.`
          } Keep the control and give it a function in the event's place (see Functions): \`setValue\` for what the page itself shows (the next step of a form, a choice, a confirmation), or one that goes somewhere for a call to action.`,
        ]),
    "- Any component takes `visibleWhen: { \"path\": \"/source/kind\", \"equals\": \"Table\" }` (or `\"in\": [ … ]`; with neither, anything there will do) and is drawn only while the data model holds that. Use it to show a field only once the choice that needs it is made.",
    "- A component is replaced whole by `updateComponents`. Anything you leave out of it, its `@metadata` included, is gone.",
    "- `@metadata: { extensions: { name: value } }` on a component, and `metadata` on `createSurface`, carry data that is never drawn. Prefix a name with whose it is (`acme_ticket`). Keep one you find on a component when you send that component again.",
    ...(takes(catalog, "sql") ? ["- SQL must be a single read-only SELECT. Never put user-typed text into SQL; sorting, filtering and paging are done by the components."] : []),
    ...(has(catalog, "Chart") ? ["- For charts over large tables, give each measure an `aggregate`."] : []),
    ...(measuresCalculate(catalog)
      ? [
          `- A rate, a share or an average made from two columns (days late per late delivery) is one measure with an \`expression\` over two sums: \`{ "expression": "days / late", "terms": { "days": { "column": "delay_days", "aggregate": "sum" }, "late": { "column": "late_deliveries", "aggregate": "sum" } } }\`. Never divide per row in SQL and average the result, which gives the mean of the groups' means, and never repeat rows to weight them.`,
        ]
      : []),
    ...(has(catalog, "Button") && options.events === undefined ? ["- Buttons send an `event` back to you with the `context` you declare. Wait for it; do not assume it happened."] : []),
    ...(has(catalog, "Form") ? ["- Values that must be checked and sent together belong in a `Form`: it marks what is required, shows each problem beside its field, and sends nothing while any is wrong. Inside a `Form` a field waits on another with its own `visibleWhen: { \"field\": \"kind\", \"equals\": \"Table\" }`. Loose inputs check themselves (`required`, `min`, `max`, `pattern`); a Button waits for them only when it names their ids in `requires`, and then sends nothing until each is in order."] : []),
    "",
    "## Getting the reply you need",
    "",
    ...(options.events?.length === 0 ? [] : [
      "- In `createSurface`, the `surfaces_expects` extension declares what you need back: an event name mapped to a JSON Schema for that event's context, e.g. `\"metadata\": { \"extensions\": { \"surfaces_expects\": { \"approve\": { \"type\": \"object\", \"properties\": { \"budget\": { \"type\": \"number\", \"minimum\": 1 } }, \"required\": [\"budget\"] } } } }`. An event that does not match is not sent; you are told why instead.",
    ]),
    `- The \`surfaces_theme\` extension, in the same place, styles this surface alone: \`{ "preset": "Ink", "mode": "dark" }\`${has(catalog, "Masthead") && has(catalog, "SectionHead") ? " (see The look)" : ""}.`,
    ...(options.events?.length === 0 ? [] : ["- `sendDataModel: true` sends the whole data model (everything the person typed) with each event."]),
    "- Every turn tells you each surface as it stands: its data model, how the person left controls (sorts, filters, columns, in the same props you set), and problems with what you drew. Fix problems with new messages; keep a person's control changes unless asked to change them.",
    "",
    ...lookSection(catalog),
    ...(described.length > 0 ? ["## Functions", "", ...described.map(([name, fn]) => functionLine(name, fn)), ""] : []),
    ...(shared.size > 0
      ? [
          "## Shared props",
          "",
          "A component that must have one of these names it on its `Needs:` line, and one it may have on its `Also takes:` line; the prop means exactly what is written here.",
          "",
          ...shared.values(),
          "",
        ]
      : []),
    "## Components",
    "",
    ...written.flatMap((name) => componentSection(catalog, name, shared)),
    ...(listed.length > 0
      ? [
          "## More components",
          "",
          "These are in the catalog too. Before you use one, read its props and an example with the `component_docs` tool (several names at once is fine), when you have one. When you have none, build with the components written out above. Never guess a component's props.",
          "",
          ...listed.map((name) => `- \`${name}\`: ${firstSentence(catalog.components[name]!.description)}`),
          "",
        ]
      : []),
    "## A complete example",
    "",
    "```json",
    ...sample.map((message) => JSON.stringify(message)),
    "```",
    "",
  ].join("\n");
}
