import { DataSourceProvider, type Labels, SurfacesText, ThemeProvider } from "@surfaces-ui/components";
import { type DataSource, pageDataSource } from "@surfaces-ui/data";
import { type Catalog, type ComponentDefinition, type PageDocument, type SurfaceAction, analyticsCatalog, childList, contractSchema, extendCatalog, pageSurface } from "@surfaces-ui/spec";
import { type ComponentRenderer, SurfaceView } from "@surfaces-ui/spec/react";
import type { ChartTone, Mode, Theme } from "@surfaces-ui/tokens";
import { StrictMode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { type Root, createRoot } from "react-dom/client";

// Catalog components as HTML elements: a page written as plain HTML places <sf-chart>, <sf-metric>, <sf-data-grid>
// and the rest wherever its own layout wants them. Every element on the page is one component of ONE surface, so
// they share a data model (a FilterBar writing `/filters` drives every view bound to it) and each is checked
// against the catalog before it is drawn, exactly as in a page document. Layout is the page's own HTML and CSS.

/** What a component of the page's own is handed to act on the shared data model. */
export interface ElementApi {
  /** Writes a value into the shared data model, as an input does: `setData("/filters", [])`. */
  setData(path: string, value: unknown): void;
  /** Sends an action the element was given in a prop, with what the person did. */
  dispatch(action: unknown, extra?: Record<string, unknown>): void;
}

/**
 * A component of the page's own, drawn as an element beside the catalog's: `RouteMap` is `<sf-route-map>`. It is
 * checked like any catalog component and shares the data model, so a binding in one of its attributes follows a
 * filter bar. What it draws is its own: nothing here themes it or checks that a person can use it.
 */
export interface ElementDefinition {
  /** What it shows, in a sentence. */
  description?: string;
  /**
   * Each prop as JSON Schema (`{ type: "number" }`), or a schema of the catalog's own kind in a build that has one.
   * A binding (`{ "@path": "/filters" }`) is accepted wherever a value is. A prop not named here is refused.
   */
  props?: Record<string, unknown>;
  /** The props that must be given. The rest may be left out. */
  required?: readonly string[];
  /**
   * Draws it with plain DOM, into a box inside the element, each time a prop's value changes (bindings already read).
   * May return a function that clears up before the next draw and when the element goes.
   */
  draw?(box: HTMLElement, props: Record<string, unknown>, api: ElementApi): void | (() => void);
  /** Draws it with React, as a renderer handed to `SurfaceView` does. Used when there is no `draw`. */
  render?: ComponentRenderer;
}

export interface ElementsOptions {
  /** A preset's name ("Berry") or a whole theme. It themes the whole document, so the page's own HTML can use `--sf-*`. A theme with no `charts` gets the chart colours that belong with its accent. */
  theme?: string | (Omit<Theme, "charts"> & { charts?: Theme["charts"]; chartTone?: ChartTone });
  /** "light", "dark" or "system" (follows the device). Defaults to "system". */
  mode?: Mode;
  /** The locale for numbers and dates, such as "en-GB". Defaults to "en-US". */
  locale?: string;
  /** Words to use instead of the English defaults, by name. */
  labels?: Partial<Labels>;
  /** Rows for source "page", by table name, beside any `<script type="application/json" data-sf-table="name">`. */
  tables?: Record<string, unknown>;
  /** The data model the elements bind to (`{ "@path": "/filters" }`), beside any `<script type="application/json" data-sf-data>`. */
  data?: Record<string, unknown>;
  /** Where the data elements read from. Defaults to the page's own rows as source "page". */
  dataSource?: DataSource;
  /** Called when a person uses a control that sends an event. The same event is dispatched on the element as `sf-action`. */
  onAction?(action: SurfaceAction): void;
  /** Components of the page's own, by name in PascalCase, each drawn as an element: `RouteMap` is `<sf-route-map>`. */
  components?: Record<string, ElementDefinition>;
}

export interface MountedElements {
  /** The element names defined, such as "sf-chart", with the catalog component each draws. */
  tags: Readonly<Record<string, string>>;
  /** Writes a value into the shared data model, as an input does: `setData("/filters", [])`. */
  setData(path: string, value: unknown): void;
  /** The shared data model as it is now. */
  getData(): unknown;
  /** Reads the elements, the tables and the JSON inside them again. Attribute changes are seen without it. */
  refresh(): void;
  /** Stops drawing. The elements stay in the page, empty. */
  unmount(): void;
}

const SLOTS = "ElementSlots";
const tagOf = (name: string): string => `sf-${name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}`;
/** Attributes that belong to HTML, not to a component, unless the component has a prop of that name. */
const GLOBAL = /^(id|class|style|hidden|slot|lang|dir|tabindex|title|role|is|part|inert|translate|draggable|contenteditable|data-.*|aria-.*)$/;

interface Checked {
  safeParse(value: unknown): { success: boolean };
}

function parsed(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return undefined;
  }
}

/**
 * An attribute is text; a prop may be a number, a list or a binding. The value is read the way the prop's own schema
 * accepts: as written when that fits (so a label of "2024" stays words), else as JSON. Text that opens with `{` or
 * `[` is tried as JSON first, so a binding is a binding even where plain text would also do. An attribute with no
 * value (`<sf-chart stacked>`) is `true`.
 */
export function attributeValue(text: string, schema: Checked | undefined): unknown {
  const json = parsed(text);
  const structured = /^\s*[[{]/.test(text);
  const candidates: unknown[] = text === "" ? [true, ""] : structured ? [...(json ? [json.value] : []), text] : [text, ...(json ? [json.value] : [])];
  if (!schema) return json && typeof json.value !== "string" ? json.value : text;
  return candidates.find((candidate) => schema.safeParse(candidate).success) ?? candidates[0];
}

/** The catalog component an element stands for: its JSON child first, then its attributes over that. */
export function elementComponent(element: Element, id: string, name: string, catalog: Catalog): { component: Record<string, unknown>; problem?: string } {
  const shape = (catalog.components[name]?.props ?? {}) as unknown as Record<string, Checked>;
  const propOf = new Map([...Object.keys(shape), "visibleWhen"].map((key) => [key.toLowerCase(), key]));
  const component: Record<string, unknown> = {};
  let problem: string | undefined;
  const script = [...element.children].find((child) => child.tagName === "SCRIPT" && child.getAttribute("type") === "application/json");
  if (script) {
    const json = parsed(script.textContent ?? "");
    if (json && json.value !== null && typeof json.value === "object" && !Array.isArray(json.value)) Object.assign(component, json.value);
    else problem = `The JSON inside <${element.tagName.toLowerCase()}> could not be read. It must be one object of the component's props.`;
  }
  for (const { name: attribute, value } of [...element.attributes]) {
    const key = propOf.get(attribute.replaceAll("-", ""));
    if (key) component[key] = attributeValue(value, shape[key]);
    else if (!GLOBAL.test(attribute)) component[attribute.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = attributeValue(value, undefined);
  }
  return { component: { ...component, id, component: name }, problem };
}

/** A binding or a function call, which may stand where any value does. */
const BOUND = [
  { type: "object", properties: { "@path": { type: "string" } }, required: ["@path"], additionalProperties: false },
  { type: "object", properties: { "@call": { type: "string" } }, required: ["@call"] },
];
type PropSchema = ComponentDefinition["props"][string];

function propSchema(name: string, prop: string, given: unknown, required: boolean): PropSchema {
  if (given !== null && typeof given === "object" && typeof (given as Checked).safeParse === "function") return given as PropSchema;
  const made = contractSchema({ anyOf: [given, ...BOUND] });
  if ("error" in made) throw new Error(`The prop "${prop}" of ${name} is not a usable JSON Schema: ${made.error}`);
  return (required ? made.schema : made.schema.optional()) as PropSchema;
}

/** A component drawn with plain DOM: its `draw` runs when a prop's value changes, never on every redraw of the page. */
function Drawn({ draw, props, setData, dispatch }: { draw: NonNullable<ElementDefinition["draw"]> } & Pick<Parameters<ComponentRenderer>[0], "props" | "setData" | "dispatch">) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef({ props, setData, dispatch });
  useEffect(() => {
    latest.current = { props, setData, dispatch };
  });
  const values = JSON.stringify(props);
  useEffect(() => {
    const cleanup = draw(box.current!, JSON.parse(values) as Record<string, unknown>, {
      setData: (path, value) => latest.current.setData(path, value),
      dispatch: (action, extra) => latest.current.dispatch(action, extra),
    });
    return typeof cleanup === "function" ? cleanup : undefined;
  }, [draw, values]);
  return <div ref={box} className="sf-element-own" />;
}

/** The page's own components as catalog definitions and renderers. Refuses what could not be drawn as an element. */
export function ownComponents(given: Record<string, ElementDefinition>): { definitions: Record<string, ComponentDefinition>; renderers: Record<string, ComponentRenderer> } {
  const definitions: Record<string, ComponentDefinition> = {};
  const renderers: Record<string, ComponentRenderer> = {};
  for (const [name, { description, props = {}, required = [], draw, render }] of Object.entries(given)) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new Error(`"${name}" is not a component name. Use letters and digits, starting with a capital: "RouteMap" is <sf-route-map>.`);
    if (!draw && !render) throw new Error(`${name} needs a draw function (plain DOM) or a render function (React).`);
    const held = ["children", "child"].find((prop) => prop in props);
    if (held) throw new Error(`${name} cannot take "${held}": an element of the page's own holds no other elements. Lay them out in the page's HTML.`);
    const missing = required.filter((prop) => !(prop in props));
    if (missing.length > 0) throw new Error(`${name} requires ${missing.join(", ")}, which ${missing.length === 1 ? "is" : "are"} not among its props.`);
    definitions[name] = {
      description: description ?? `${name}, a component of this page's own.`,
      props: Object.fromEntries(Object.entries(props).map(([prop, schema]) => [prop, propSchema(name, prop, schema, required.includes(prop))])),
      example: { id: "example", component: name },
    };
    renderers[name] = draw ? ({ props: values, setData, dispatch }) => <Drawn draw={draw} props={values} setData={setData} dispatch={dispatch} /> : render!;
  }
  return { definitions, renderers };
}

interface Host {
  schedule(): void;
}

// Elements say they are in the page whether or not anything is drawing yet, so the script's place in the page does
// not matter and a second `defineElements` finds them.
const connected = new Set<HTMLElement>();
const ids = new WeakMap<Element, string>();
const counts = new Map<string, number>();
let host: Host | undefined;

function idOf(element: Element, name: string): string {
  if (element.id) return element.id;
  let id = ids.get(element);
  if (!id) {
    const n = (counts.get(name) ?? 0) + 1;
    counts.set(name, n);
    id = `${tagOf(name)}-${n}`;
    ids.set(element, id);
  }
  return id;
}

function define(tag: string, name: string): void {
  if (customElements.get(tag)) return;
  customElements.define(
    tag,
    class extends HTMLElement {
      static component = name;
      #seen = new MutationObserver((changes) => {
        if (changes.some((change) => change.attributeName !== "class" && change.attributeName !== "style")) host?.schedule();
      });
      connectedCallback() {
        // The surface's own box: text colour and font from the theme, and the container the components respond to.
        this.classList.add("sf-element", "sf-surface", "sf-container");
        connected.add(this);
        this.#seen.observe(this, { attributes: true });
        host?.schedule();
      }
      disconnectedCallback() {
        connected.delete(this);
        this.#seen.disconnect();
        host?.schedule();
      }
    },
  );
}

const inOrder = (a: Element, b: Element): number => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

function jsonScripts(attribute: string): { name: string; text: string }[] {
  return [...document.querySelectorAll(`script[type="application/json"][${attribute}]`)].map((script) => ({ name: script.getAttribute(attribute) ?? "", text: script.textContent ?? "" }));
}

/**
 * Starts drawing every `<sf-*>` element in the document, now and as they are added, removed or changed.
 *
 *   <sf-metric source-id="page" sql="SELECT * FROM bills" value='{"column":"amount","aggregate":"sum"}' label="Total"></sf-metric>
 *   <script type="application/json" data-sf-table="bills">[{ "due": "2026-01-05", "amount": 80 }]</script>
 *   <script>surfaces.defineElements({ theme: "Berry" })</script>
 *
 * A component that lays other components out (Row, Column, Grid, Card) has no element: the page's HTML does that.
 */
export function startElements(options: ElementsOptions, renderers: Record<string, ComponentRenderer>, theme: Theme): MountedElements {
  if (host) throw new Error("The elements are already being drawn. Call unmount() on the first before starting again.");
  const own = ownComponents(options.components ?? {});
  const names = [
    ...Object.entries(analyticsCatalog.components)
      .filter(([, definition]) => !("children" in definition.props) && !("child" in definition.props))
      .map(([name]) => name),
    ...Object.keys(own.definitions),
  ];
  const tags = Object.fromEntries(names.map((name) => [tagOf(name), name]));
  const catalog = extendCatalog(analyticsCatalog, {
    id: "urn:surfaces:catalog:elements:v1",
    title: "Elements",
    description: "The analytics catalog, with each component placed by the page's own HTML.",
    components: {
      ...own.definitions,
      [SLOTS]: {
        description: "Draws each child in the HTML element that stands for it. Made by the page script, never written by hand.",
        props: { children: childList },
        example: { id: "root", component: SLOTS, children: [] },
      },
    },
  });

  const places = new Map<string, HTMLElement>();
  const problems = new Map<string, string>();
  let write: ((path: string, value: unknown) => void) | undefined;
  const waiting: [string, unknown][] = [];

  // Every element is a child of this one component, drawn into its own element. One surface, so one data model.
  function Slots({ component, child, setData }: Parameters<ComponentRenderer>[0]) {
    useEffect(() => {
      write = setData;
      for (const [path, value] of waiting.splice(0)) setData(path, value);
    });
    return (
      <>
        {(component.children as string[]).map((id) => {
          const place = places.get(id);
          if (!place) return null;
          const problem = problems.get(id);
          return createPortal(
            problem ? (
              <p className="sf-surface-notice" role="note">
                {problem}
              </p>
            ) : (
              child(id)
            ),
            place,
            id,
          );
        })}
      </>
    );
  }
  const drawn: Record<string, ComponentRenderer> = { ...renderers, ...own.renderers, [SLOTS]: (props) => <Slots {...props} /> };

  const anchor = document.createElement("div");
  anchor.dataset.sfElements = "";
  document.body.append(anchor);
  const style = document.createElement("style");
  // No specificity, so the page's own CSS decides how an element sits in its layout.
  // A badge sits in a line of the page's own text. Every element is a size container (`sf-container`), which gives it no
  // width of its own, so in a flex row or a line of text a badge was as wide as nothing and its words wrapped over what
  // stood beside it. A badge's host is therefore not a container: it is as wide as its words.
  style.textContent =
    ":where(.sf-element){display:block;min-width:0}sf-badge.sf-element{display:inline-block;container-type:normal;min-width:max-content;vertical-align:middle}:where(.sf-element-own){display:contents}";
  document.head.append(style);
  const root: Root = createRoot(anchor);

  const model: Record<string, unknown> = { ...options.data };
  for (const { text } of jsonScripts("data-sf-data")) {
    const json = parsed(text);
    if (json && json.value !== null && typeof json.value === "object") Object.assign(model, json.value);
  }
  let current: unknown = model;
  let rows: { key: string; source: DataSource } | undefined;
  const dataSource = (): DataSource => {
    if (options.dataSource) return options.dataSource;
    const scripts = jsonScripts("data-sf-table");
    const key = scripts.map(({ name, text }) => `${name}\n${text}`).join("\n\n");
    // The same rows are the same source, so a redraw for a changed attribute reads nothing again.
    if (rows?.key !== key) {
      const tables: Record<string, unknown> = { ...options.tables };
      for (const { name, text } of scripts) tables[name] = parsed(text)?.value ?? [];
      rows = { key, source: pageDataSource({ tables }) };
    }
    return rows.source;
  };

  const draw = () => {
    places.clear();
    problems.clear();
    const components: Record<string, unknown>[] = [];
    for (const element of [...connected].sort(inOrder)) {
      const name = (element.constructor as unknown as { component: string }).component;
      const id = idOf(element, name);
      if (places.has(id)) continue;
      const { component, problem } = elementComponent(element, id, name, catalog);
      places.set(id, element);
      if (problem) problems.set(id, problem);
      components.push(component);
    }
    const page = {
      id: "elements",
      title: document.title,
      a2ui: "1.0",
      catalogId: catalog.id,
      components: [{ id: "root", component: SLOTS, children: components.map((component) => component.id) }, ...components],
      data: model,
    } as unknown as PageDocument;
    root.render(
      <StrictMode>
        <SurfacesText locale={options.locale} labels={options.labels}>
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="root">
            <DataSourceProvider dataSource={dataSource()}>
              <SurfaceView
                surface={pageSurface(page)}
                catalog={catalog}
                renderers={drawn}
                onAction={(action) => {
                  options.onAction?.(action);
                  (places.get(action.sourceComponentId) ?? document).dispatchEvent(new CustomEvent("sf-action", { detail: action, bubbles: true }));
                }}
                onDataChange={(data) => {
                  current = data;
                  document.dispatchEvent(new CustomEvent("sf-data", { detail: data }));
                }}
                onProblem={(problem) => {
                  console.warn(`Surfaces UI: ${problem.path} ${problem.message}`);
                  document.dispatchEvent(new CustomEvent("sf-problem", { detail: problem }));
                }}
              />
            </DataSourceProvider>
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  };

  let queued = false;
  let stopped = false;
  const mine: Host = {
    schedule() {
      if (queued || stopped) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (!stopped) draw();
      });
    },
  };
  host = mine;
  for (const [tag, name] of Object.entries(tags)) define(tag, name);
  draw();

  return {
    tags,
    setData(path, value) {
      if (write) write(path, value);
      else waiting.push([path, value]);
    },
    getData: () => current,
    refresh: draw,
    unmount() {
      stopped = true;
      if (host === mine) host = undefined;
      root.unmount();
      anchor.remove();
      style.remove();
    },
  };
}
