import { DataSourceProvider, FailureReasons, type Labels, SurfacesText, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import { type DataSource, type Operations, pageDataSource } from "@surfaces-ui/data";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { type AppDocument, type DeckDocument, type PageDocument, type SurfaceAction, analyticsCatalog, appOperationChecks, pageSurface, parseApp, parseDeck, validateApp, validateDeck } from "@surfaces-ui/spec";
import { AppView, type ComponentRenderer, DeckView, type ImageResolver, SurfaceView, analyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { type ChartTone, type Mode, type Theme, chartColorsFrom, defaultTheme, presetByName } from "@surfaces-ui/tokens";
import { StrictMode, useEffect, useState } from "react";
import { type Root, createRoot } from "react-dom/client";
import { type ElementApi, type ElementDefinition, type ElementsOptions, type MountedElements, startElements } from "./elements.js";

/**
 * A whole theme. One with no `charts` is given chart colours that lead with its accent, with the colours beside it
 * as `chartTone` says: "full" (the default), "muted" or "ink" (greys of the text first).
 */
export type PageTheme = Omit<Theme, "charts"> & { charts?: Theme["charts"]; chartTone?: ChartTone };

export interface MountOptions {
  /** A preset's name ("Berry") or a whole theme. Defaults to the first preset. */
  theme?: string | PageTheme;
  /** "light", "dark" or "system" (follows the device). Defaults to "system". */
  mode?: Mode;
  /** The locale for numbers and dates, such as "en-GB". Defaults to "en-US". */
  locale?: string;
  /** Words to use instead of the English defaults, by name (see `defaultLabels` in @surfaces-ui/components). */
  labels?: Partial<Labels>;
  /**
   * Where the data components read from. Defaults to the page's own rows,
   * `page.data.tables`, as source "page" (see `pageDataSource`).
   */
  dataSource?: DataSource;
  /**
   * Keeps a database's own error text from the people reading the page: a failed table, chart or number shows its
   * plain sentence and "Try again", with no "What went wrong". For pages whose readers should not see table names,
   * column names or SQL.
   */
  hideFailureReasons?: boolean;
  /** Called when a person uses a button or another control that sends an event. */
  onAction?(action: SurfaceAction): void;
  /** Called with the page's whole data after a person changes it through an input. */
  onDataChange?(data: unknown): void;
}

export interface MountedPage {
  /** Draws a new version of the page in the same place (new data, new layout). */
  update(page: PageDocument): void;
  /** Removes the page and everything it drew. */
  unmount(): void;
}

/**
 * Catalog components this script does not carry, with what each reads from. They ask a backend of their own for
 * what they show, and a plain page has no way to give them one, so a page that names one gets a notice in its
 * place. They are drawn in a React app (`@surfaces-ui/spec/react`), inside the provider named.
 */
const LEFT_OUT: Readonly<Record<string, { reads: string; provider: string }>> = {
  AlertList: { reads: "alerts", provider: "AlertsProvider" },
  AlertEditor: { reads: "alerts", provider: "AlertsProvider" },
  ColumnLineageView: { reads: "lineage", provider: "LineageProvider" },
};

const pageRenderers: Record<string, ComponentRenderer> = {
  ...analyticsRenderers,
  ...Object.fromEntries(
    Object.entries(LEFT_OUT).map(([name, { reads, provider }]): [string, ComponentRenderer] => [
      name,
      () => (
        <p className="sf-surface-notice" role="note">
          {`${name} is not in the plain page script, which has nowhere to read ${reads} from. It is drawn in a React app, inside ${provider}.`}
        </p>
      ),
    ]),
  ),
};

function themeFrom(theme: MountOptions["theme"]): Theme {
  if (theme === undefined) return defaultTheme;
  // A page with colours of its own has charts that lead with its own accent, not the default blue.
  if (typeof theme !== "string") {
    const { chartTone, ...rest } = theme;
    return { ...rest, charts: theme.charts ?? chartColorsFrom(theme, chartTone) };
  }
  const found = presetByName(theme);
  if (!found) throw new Error(`There is no theme called "${theme}".`);
  return found;
}

/**
 * Draws a page (plain JSON: catalog components and their data) into an
 * element, themed, with its data components reading the page's own rows.
 *
 *   <link rel="stylesheet" href="surfaces-page.css">
 *   <script src="echarts.js"></script>
 *   <script src="surfaces-page.js"></script>
 *   <script>surfaces.mountPage(document.getElementById("app"), page, { theme: "Berry" })</script>
 *
 * Every component is checked against the catalog before it is drawn; anything
 * unknown or malformed is shown as a small notice, never rendered.
 */
export function mountPage(element: Element, page: PageDocument, options: MountOptions = {}): MountedPage {
  const theme = themeFrom(options.theme);
  if (options.locale !== undefined) {
    try {
      Intl.getCanonicalLocales(options.locale.replaceAll("_", "-"));
    } catch {
      throw new Error(`"${options.locale}" is not a locale; use a tag such as "en-US".`);
    }
  }
  const root: Root = createRoot(element);
  const draw = (current: PageDocument) => {
    const data = options.dataSource ?? pageDataSource(current.data);
    root.render(
      <StrictMode>
        <SurfacesText locale={options.locale} labels={options.labels}>
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped">
            <DataSourceProvider dataSource={data}>
              <FailureReasons hidden={options.hideFailureReasons === true}>
              <SurfaceView
                surface={pageSurface(current)}
                catalog={analyticsCatalog}
                renderers={pageRenderers}
                onAction={options.onAction}
                onDataChange={options.onDataChange}
              />
            </FailureReasons>
            </DataSourceProvider>
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  };
  draw(page);
  return { update: draw, unmount: () => root.unmount() };
}

export interface MountAppOptions extends Omit<MountOptions, "onAction" | "onDataChange"> {
  /** Rows for source "page", as a page's `data.tables` holds them, when no `dataSource` is given. */
  tables?: Record<string, unknown>;
  /** Events the app does not handle itself (a form's submit, a choice), with the route they came from. */
  onAction?(action: SurfaceAction, route: string): void;
  /** Whether the document's title follows the page shown: "Orders · Shop". Defaults to true. */
  setTitle?: boolean;
  /**
   * Where the app's `run` actions go: any `Operations` (a client over `fetch` to your own route,
   * `connectOperations`, `memoryOperations` from `@surfaces-ui/data` in a build of your own). The backend decides what each operation does and who may run
   * it. A person is asked to approve what the backend will not run without them. With none, a `run` goes to
   * `onAction` like any other event.
   */
  operations?: Operations;
  /**
   * The operations the backend defines (`(await operations.listOperations({})).operations`), to check the app
   * against before it is drawn: an operation the backend does not have, or an argument it does not take, refuses
   * the app. Left out, only what the document itself shows is checked.
   */
  operationDefinitions?: readonly OperationDefinition[];
}

export interface MountedApp {
  /** Runs a new version of the app in the same place, at the same address. */
  update(app: AppDocument): void;
  /** Removes the app and stops following the address. */
  unmount(): void;
}

function HashApp({ app, options }: { app: AppDocument; options: MountAppOptions }) {
  const routing = useHashLocation();
  return (
    <AppView
      app={app}
      catalog={analyticsCatalog}
      renderers={pageRenderers}
      {...routing}
      onAction={options.onAction}
      operations={options.operations}
      operationDefinitions={options.operationDefinitions}
      onPage={options.setTitle === false ? undefined : ({ title }) => (document.title = title === app.title ? app.title : `${title} · ${app.title}`)}
    />
  );
}

/**
 * Runs a whole app (an `AppDocument`: pages on routes, shared values, navigation) in an element, with the route in
 * the address's hash ("#/orders/A-1"), so it needs no server and Back and a shared link work.
 *
 *   <script>surfaces.mountApp(document.getElementById("app"), app, { dataSource })</script>
 *
 * The document is checked first: an app with a broken route, link or binding is refused with every problem listed,
 * never half drawn.
 */
export function mountApp(element: Element, app: AppDocument, options: MountAppOptions = {}): MountedApp {
  const theme = themeFrom(options.theme);
  const checked = (given: AppDocument): AppDocument => {
    const parsed = parseApp(given);
    const problems = "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog, options.operationDefinitions ? appOperationChecks(options.operationDefinitions) : {});
    if (problems.length > 0) throw new Error(`The app has problems:\n${problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
    return (parsed as { app: AppDocument }).app;
  };
  const first = checked(app);
  const root: Root = createRoot(element);
  const data = options.dataSource ?? pageDataSource({ tables: options.tables ?? {} });
  const draw = (current: AppDocument) => {
    root.render(
      <StrictMode>
        <SurfacesText locale={options.locale} labels={options.labels}>
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped">
            <DataSourceProvider dataSource={data}>
              <FailureReasons hidden={options.hideFailureReasons === true}>
              <HashApp app={current} options={options} />
            </FailureReasons>
            </DataSourceProvider>
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  };
  draw(first);
  return { update: (next) => draw(checked(next)), unmount: () => root.unmount() };
}

export interface MountDeckOptions extends Omit<MountOptions, "onDataChange"> {
  /** The rows its free slides read, by table name, as source "page". Ignored when `dataSource` is given. */
  tables?: Record<string, unknown>;
  /**
   * Where each picture is: the address to load for the name a slide gave (`media.src`), by name, or a function that
   * answers it. A name with no address is shown as its description; a slide never loads an address it wrote itself.
   */
  images?: Record<string, string> | ImageResolver;
}

export interface MountedDeck {
  /** Draws the deck again after it changed. Refused, with every problem, when the new one is not valid. */
  update(deck: DeckDocument): void;
  unmount(): void;
}

/** The slide in the address (`#<slide id>`), so a reload, Back and a shared link keep the place. */
function HashDeck({ deck, options }: { deck: DeckDocument; options: MountDeckOptions }) {
  const read = () => decodeURIComponent(window.location.hash.slice(1));
  const [at, setAt] = useState(read);
  useEffect(() => {
    const changed = () => setAt(read());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const images = options.images;
  const resolve: ImageResolver | undefined = typeof images === "function" ? images : images ? (name) => (Object.hasOwn(images, name) ? images[name] : undefined) : undefined;
  return (
    <DeckView
      deck={deck}
      catalog={analyticsCatalog}
      renderers={pageRenderers}
      fit="box"
      current={deck.slides.some((slide) => slide.id === at) ? at : deck.slides[0]!.id}
      onCurrent={(id) => {
        window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
        setAt(id);
      }}
      resolveImage={resolve}
      onAction={options.onAction}
    />
  );
}

/**
 * Draws a deck (plain JSON: slides, each one of four layouts) into an element, one slide at a time, with the slide
 * in the address. Printing the page gives every slide, one to a sheet: a PDF from the browser's own print dialog.
 *
 *   <script>surfaces.mountDeck(document.getElementById("deck"), deck, { images: { workspace: "/shots/workspace.jpg" } })</script>
 *
 * The element needs a height (the deck fills it). The document is checked first: a deck with a malformed slide is
 * refused with every problem listed, never half drawn.
 */
export function mountDeck(element: Element, deck: DeckDocument, options: MountDeckOptions = {}): MountedDeck {
  const theme = themeFrom(options.theme);
  const checked = (given: DeckDocument): DeckDocument => {
    const parsed = parseDeck(given);
    const problems = "problems" in parsed ? parsed.problems : validateDeck(parsed.deck, analyticsCatalog);
    if (problems.length > 0) throw new Error(`The deck has problems:\n${problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
    return (parsed as { deck: DeckDocument }).deck;
  };
  const first = checked(deck);
  const root: Root = createRoot(element);
  const data = options.dataSource ?? pageDataSource({ tables: options.tables ?? {} });
  const draw = (current: DeckDocument) => {
    root.render(
      <StrictMode>
        <SurfacesText locale={options.locale} labels={options.labels}>
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped">
            <DataSourceProvider dataSource={data}>
              <FailureReasons hidden={options.hideFailureReasons === true}>
              <HashDeck deck={current} options={options} />
            </FailureReasons>
            </DataSourceProvider>
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  };
  draw(first);
  return { update: (next) => draw(checked(next)), unmount: () => root.unmount() };
}

/**
 * Draws every `<sf-*>` element in the document: catalog components placed by the page's own HTML, sharing one data
 * model, each checked against the catalog like a page document's. See `src/elements.tsx`.
 *
 *   <sf-chart source-id="page" sql="SELECT * FROM bills" type="line" x="due" y='[{"column":"amount","aggregate":"sum"}]' label="Bills"></sf-chart>
 *   <script>surfaces.defineElements()</script>
 */
export function defineElements(options: ElementsOptions = {}): MountedElements {
  return startElements(options, pageRenderers, themeFrom(options.theme));
}
export type { ElementApi, ElementDefinition, ElementsOptions, MountedElements };

export { pageDataSource, plainRows } from "@surfaces-ui/data";
export { parseApp, parseDeck, validateApp, validateDeck } from "@surfaces-ui/spec";
export { presets } from "@surfaces-ui/tokens";
