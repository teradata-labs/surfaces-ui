import { DataSourceProvider, type Labels, SurfacesText, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import { type DataSource, type Operations, pageDataSource } from "@surfaces-ui/data";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { type AppDocument, type PageDocument, type SurfaceAction, analyticsCatalog, appOperationChecks, pageSurface, parseApp, validateApp } from "@surfaces-ui/spec";
import { AppView, type ComponentRenderer, SurfaceView, analyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { type FontLoading, type Mode, type Theme, defaultTheme, presetByName } from "@surfaces-ui/tokens";
import { StrictMode } from "react";
import { type Root, createRoot } from "react-dom/client";

export interface MountOptions {
  /** A preset's name ("Berry") or a whole theme. Defaults to the first preset. */
  theme?: string | Theme;
  /** "light", "dark" or "system" (follows the device). Defaults to "system". */
  mode?: Mode;
  /**
   * Where the font files for the typefaces the page's theme names come from: `"cdn"` (jsDelivr, at exact versions; the
   * default here, as this script itself comes from there), `{ base }` for your own copy of the same files, or `false`
   * for none. A typeface that does not load reads in its fallback stack.
   */
  fonts?: FontLoading;
  /**
   * The page is the whole document: the document behind it takes the page theme's ground and colour scheme, so no strip
   * of the host's own shows around it. Pages that sit inside other content leave it off (the default).
   */
  ground?: boolean;
  /** The locale for numbers and dates, such as "en-GB". Defaults to "en-US". */
  locale?: string;
  /** Words to use instead of the English defaults, by name (see `defaultLabels` in @surfaces-ui/components). */
  labels?: Partial<Labels>;
  /**
   * Where the data components read from. Defaults to the page's own rows,
   * `page.data.tables`, as source "page" (see `pageDataSource`).
   */
  dataSource?: DataSource;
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
  if (typeof theme !== "string") return theme;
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
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped" fonts={options.fonts ?? "cdn"} paintDocument={options.ground}>
            <DataSourceProvider dataSource={data}>
              <SurfaceView
                surface={pageSurface(current)}
                catalog={analyticsCatalog}
                renderers={pageRenderers}
                documentGround={options.ground}
                onAction={options.onAction}
                onDataChange={options.onDataChange}
              />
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
          <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped" fonts={options.fonts ?? "cdn"} paintDocument={options.ground}>
            <DataSourceProvider dataSource={data}>
              <HashApp app={current} options={options} />
            </DataSourceProvider>
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  };
  draw(first);
  return { update: (next) => draw(checked(next)), unmount: () => root.unmount() };
}

export { pageDataSource, plainRows } from "@surfaces-ui/data";
export { parseApp, validateApp } from "@surfaces-ui/spec";
export { presets } from "@surfaces-ui/tokens";
