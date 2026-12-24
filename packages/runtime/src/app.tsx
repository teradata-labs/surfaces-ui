import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PageDocument } from "@surfaces-ui/document";
import { type AppDocument, type AppNavItem, type AppStateValue, appStateDefaults, fitsStateType, isSlotPage, mergeAppState } from "@surfaces-ui/document";
import { type Catalog, type FunctionImpl, resolve } from "@surfaces-ui/document";
import { pageSurface } from "@surfaces-ui/document";
import { findRoute, pathSegments, routeValueNames } from "@surfaces-ui/document";
import type { SurfaceAction, SurfaceComponent } from "@surfaces-ui/document";
import { useRecorder } from "@surfaces-ui/trace/react";
import { OperationScope, type RunAnswer, type RunApproval, type RunDefinition, type RunJsonObject, type RunOperations, type RunReceipt, skippedByReason, useOperationRuns } from "./operations.js";
import { type ReadRecord, type UnsavedChange, UnsavedScope, useRecord, useUnsavedGuard, useUnsavedStore } from "./records.js";
import { AppLinksContext, type AppLinks } from "./appLinks.js";
import { type ComponentRenderer, type SurfaceViewProps, SurfaceView } from "./Surface.js";

/** What the app's navigation is drawn from: `AppView`'s `nav` is given this. */
export interface AppNavProps {
  /** The app's title. */
  title: string;
  /** The app's `nav`, each with the address to put in a link and whether it is where the app is now. */
  items: (AppNavItem & { href: string; current: boolean })[];
  /** The `to` of the current item, when the page shown is under one. */
  current?: string;
  /** Goes to a route of the app, in place. */
  go(to: string): void;
  /** What the host gave as `navFooter`. */
  footer?: ReactNode;
}

export interface AppViewProps extends Pick<SurfaceViewProps, "themeScope" | "imageScope" | "resolveImage"> {
  app: AppDocument;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** Where the app is: a path of it with its query, "/orders/A-1?region=EU". The host holds it (hash, history, a router). */
  location: string;
  /** Goes to another address of the app. `replace` when only a kept value changed, so Back skips it. */
  onNavigate(path: string, options?: { replace?: boolean }): void;
  /** The href for a path of the app, for links a person can also open elsewhere. Defaults to the path itself. */
  href?(path: string): string;
  /** Events the app does not handle itself (a form's submit, a choice for an agent), with the route they came from. */
  onAction?(action: SurfaceAction, route: string): void;
  /** Where `keep: "session"` values are kept. Defaults to `sessionStorage`; null keeps none. */
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  /**
   * The host's own components for the app's slot pages, by slot name (`{ route: "/chat", slot: "chat", title }`): what
   * a document cannot hold, such as a chat connected to an agent.
   */
  slots?: Record<string, ReactNode>;
  /**
   * Draws the app's navigation (`app.nav`) with the host's own components. Left out, it is a plain `nav` holding a
   * list of links, so an app can always be moved through.
   */
  nav?(props: AppNavProps): ReactNode;
  /** Shown under the navigation: a theme picker, who is signed in. */
  navFooter?: ReactNode;
  /**
   * Where the app's `run` actions go: any `Operations` (`@surfaces-ui/data`): `memoryOperations`, a client over
   * `fetch` to the team's own route, the Connect client. The backend decides what each operation does, who may run it
   * and whether a person must approve; this shell never assumes which backend it is. With none, a `run` goes to
   * `onAction` like any other event.
   */
  operations?: RunOperations;
  /**
   * Asks the person to approve an operation the server will not run without them, with the host's own dialog. It is
   * called only after the digest of what it is given has been checked. Resolve with the answer, or with nothing when
   * the person left without one. With none, such an operation is not run and the control says so.
   */
  confirm?(request: RunApproval): Promise<RunAnswer | undefined>;
  /**
   * The digest of what an approval shows: `approvalDigest` from `@surfaces-ui/data`. Recomputed before approval is
   * offered; approval is never offered when it differs from the server's, or when none is given.
   */
  digest?(content: { sql: string; subject: RunJsonObject }): Promise<string>;
  /**
   * For `run`'s `matching`: the query of a data component of the page as a `ViewQuery`, and its source, from the
   * component as written and the page's data. Only a host knows how its components query.
   */
  matchingQuery?(component: SurfaceComponent, data: unknown): { sourceId: string; query: object } | undefined;
  /** Draws what a partial run skipped, with the host's own components. Left out, a plain list and a button. */
  receipt?(receipt: RunReceipt): ReactNode;
  /**
   * The operations the backend has, when the host already holds them (`Operations.listOperations`). A component that
   * draws from a definition (a record form's fields) then needs no call of its own, and a server render has its fields.
   */
  operationDefinitions?: readonly RunDefinition[];
  /**
   * Reads the one row a page's `record` names: `recordReader(dataSource)` from `@surfaces-ui/components` over any
   * `DataSource`, or the host's own. With none, a page with a `record` says it cannot be read.
   */
  readRecord?: ReadRecord;
  /**
   * Asks the person before the app leaves a page with changes that are not saved, with the host's own dialog:
   * resolve true to leave. Left out, the browser's own `confirm`.
   */
  leave?(request: LeaveRequest): Promise<boolean> | boolean;
  /** Told when the shown page changes, with its title: for a document title. */
  onPage?(page: { route: string; title: string }): void;
  className?: string;
  /**
   * A class for the page on show, put on its surface's own box (`sf-surface`), inside the page's theme: for a host
   * that styles pages apart (a backdrop, a width for the content). Slot pages are the host's own and take none.
   */
  pageClassName?(shown: { route: string; page: PageDocument }): string | undefined;
}

/** What is asked before leaving a page with unsaved changes. */
export interface LeaveRequest {
  /** Where the app would go. */
  to: string;
  /** What has changes that are not saved. */
  changes: readonly UnsavedChange[];
}

const plainLeave = () => (typeof window === "undefined" || typeof window.confirm !== "function" ? true : window.confirm("You have changes that are not saved. Leave without saving them?"));

const SESSION_KEY = (app: AppDocument) => `surfaces:app:${app.id}`;

function readParam(raw: string | null, type: AppStateValue["type"]): unknown {
  if (raw === null) return undefined;
  if (type === "number") {
    const n = Number(raw);
    return raw.trim() !== "" && Number.isFinite(n) ? n : undefined;
  }
  if (type === "boolean") return raw === "true" ? true : raw === "false" ? false : undefined;
  return type === "string" ? raw : undefined;
}

/** The values kept in an address, read from its query. */
function fromQuery(app: AppDocument, query: string): Record<string, unknown> {
  const params = new URLSearchParams(query);
  const out: Record<string, unknown> = {};
  for (const [name, declared] of Object.entries(app.state ?? {})) {
    if (declared.keep !== "url") continue;
    const value = readParam(params.get(declared.param ?? name), declared.type);
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/** The query that keeps the `keep: "url"` values, in the order they are declared. */
function toQuery(app: AppDocument, state: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [name, declared] of Object.entries(app.state ?? {})) {
    if (declared.keep !== "url") continue;
    const value = state[name];
    if (value === undefined || value === null || value === "" || (declared.default !== undefined && value === declared.default)) continue;
    params.set(declared.param ?? name, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * What a `navigate` carries besides its route's own values: those of its `values` that the app declares and keeps in
 * the address. Anything else in `values` is the route's, or nothing, and is left alone.
 */
function carried(app: AppDocument, context: Record<string, unknown>): Record<string, unknown> | undefined {
  const values = context.values;
  if (values === null || typeof values !== "object" || Array.isArray(values)) return undefined;
  const inRoute = typeof context.route === "string" ? routeValueNames(context.route) : [];
  const out: Record<string, unknown> = {};
  for (const [name, declared] of Object.entries(app.state ?? {})) {
    if (declared.keep !== "url" || inRoute.includes(name) || !Object.hasOwn(values, name)) continue;
    const value = (values as Record<string, unknown>)[name];
    // A binding that held nothing leaves the value as it is; an empty one clears it.
    if (value !== undefined) out[name] = value === "" ? null : value;
  }
  return Object.keys(out).length ? out : undefined;
}

function fromSession(app: AppDocument, storage: AppViewProps["storage"]): Record<string, unknown> {
  if (!storage) return {};
  try {
    const kept = JSON.parse(storage.getItem(SESSION_KEY(app)) ?? "{}") as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    // A kept value that no longer fits what the app declares is dropped; the rest stand.
    for (const [name, declared] of Object.entries(app.state ?? {})) if (declared.keep === "session" && Object.hasOwn(kept, name) && fitsStateType(kept[name], declared.type)) out[name] = kept[name];
    return out;
  } catch {
    return {};
  }
}

const defaultStorage = (): AppViewProps["storage"] => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

/** A part of an app the host did not give: the reader is told once in plain words; which part it was goes to the developer's console. */
function MissingSlot({ name }: { name: string }) {
  useEffect(() => console.warn(`The host has not given the "${name}" part of this app.`), [name]);
  return <p className="sf-surface-quiet">This part is not available right now.</p>;
}

/**
 * Runs an app document: the page on the current route, with the app's shared values at `/app` and the address's at
 * `/@route`; `navigate` and links to a route go there through the host; values declared `keep: "url"` live in the
 * address and `keep: "session"` in the tab's storage. The host gives the location and a way to change it, so this
 * never touches the window's history itself: `mountApp` (hash routing) and a React app with its own router both use it.
 */
export function AppView({ app, catalog, renderers, location, onNavigate, href = (path) => path, onAction, storage: given, slots, nav, navFooter, onPage, themeScope, imageScope, resolveImage, operations, confirm, digest, matchingQuery, receipt, operationDefinitions, readRecord, leave, className, pageClassName }: AppViewProps) {
  const storage = useMemo(() => (given === undefined ? defaultStorage() : given), [given]);
  const [path = "/", query = ""] = location.split("?", 2) as [string?, string?];
  const [state, setState] = useState<Record<string, unknown>>(() => ({ ...appStateDefaults(app), ...fromSession(app, storage), ...fromQuery(app, query) }));

  // A value in the address wins when the address changes (Back, a shared link).
  const urlKey = JSON.stringify(fromQuery(app, query));
  useEffect(() => {
    const fromUrl = fromQuery(app, query);
    setState((current) => {
      const next = { ...current };
      for (const [name, declared] of Object.entries(app.state ?? {})) {
        if (declared.keep !== "url") continue;
        if (Object.hasOwn(fromUrl, name)) next[name] = fromUrl[name];
        else if (declared.default !== undefined) next[name] = structuredClone(declared.default);
        else delete next[name];
      }
      return next;
    });
  }, [urlKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const parts = pathSegments(path);
  const match = parts ? findRoute(app.pages, parts) : undefined;
  const slot = match && isSlotPage(match.entry) ? match.entry : undefined;
  const page = match && !isSlotPage(match.entry) ? match.entry.page : undefined;

  // `carry` is what a `navigate` takes along: values the app keeps in the address, set as the app goes there.
  const go = (to: string, carry?: Record<string, unknown>) => {
    const [target = "/"] = to.split("?", 1);
    const segments = pathSegments(target);
    if (!segments || !findRoute(app.pages, segments)) return;
    onNavigate(`${target}${toQuery(app, carry ? mergeAppState(app, state, carry) : state)}`);
  };
  // Leaving a page with changes that are not saved asks first. `except` is the component whose own operation is
  // moving the app on (`then`): what it held was just saved.
  const unsaved = useUnsavedStore();
  useUnsavedGuard(unsaved);
  const going = useRef(go);
  going.current = go;
  const asking = useRef(false);
  const leaveTo = (to: string, except?: { surfaceId: string; componentId: string }, carry?: Record<string, unknown>) => {
    const changes = unsaved.list().filter((change) => !(except && change.surfaceId === except.surfaceId && change.componentId === except.componentId));
    if (changes.length === 0) return go(to, carry);
    if (asking.current) return;
    asking.current = true;
    const from = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    Promise.resolve()
      .then(() => (leave ?? plainLeave)({ to, changes }))
      .then(
        (yes) => {
          asking.current = false;
          if (yes === true) going.current(to, carry);
          else if (from?.isConnected) from.focus();
        },
        () => {
          asking.current = false;
        },
      );
  };
  const links: AppLinks = { href: (to) => href(to), go: (to) => leaveTo(to) };

  const changeState = (written: unknown) => {
    setState((current) => {
      const next = mergeAppState(app, current, written);
      if (storage) {
        const session = Object.fromEntries(Object.entries(app.state ?? {}).filter(([name, d]) => d.keep === "session" && next[name] !== undefined).map(([name]) => [name, next[name]]));
        try {
          storage.setItem(SESSION_KEY(app), JSON.stringify(session));
        } catch {
          // Storage full or refused: the value is kept while the app is open.
        }
      }
      const kept = toQuery(app, next);
      if (kept !== (query ? `?${query}` : "")) queueMicrotask(() => onNavigate(`${path}${kept}`, { replace: true }));
      return next;
    });
  };

  // Moving to another page puts focus on it, so a keyboard or screen reader is not left on a link that is gone.
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (page || slot) onPage?.({ route: match!.entry.route, title: page?.title ?? slot!.title });
    if (first.current) {
      first.current = false;
      return;
    }
    main.current?.focus();
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Operations: the `run` action goes to the host's `Operations`; how each went is laid into its page at `/@run`.
  const recorder = useRecorder();
  const drawnNow = useRef<{ components: Record<string, SurfaceComponent>; data: unknown } | undefined>(undefined);
  const ran = useOperationRuns(operations, {
    confirm,
    digest,
    route: () => match?.entry.route ?? path,
    matching: (componentId) => {
      const shown = drawnNow.current;
      const component = shown && Object.hasOwn(shown.components, componentId) ? shown.components[componentId] : undefined;
      return component && matchingQuery ? matchingQuery(component, shown!.data) : undefined;
    },
    // The operation, how it ended and the digest of what was approved: never an argument's value.
    record: (run) => recorder?.record({ kind: "service", name: `Operations.run ${run.operation}`, status: run.status === "done" || run.status === "partial" ? "ok" : run.status === "invalid" || run.status === "not answered" || run.status === "not approved" ? "warning" : "error", durationMs: run.durationMs, componentId: run.componentId, detail: { service: "Operations", method: "run", operation: run.operation, outcome: run.status, runId: run.runId, digest: run.digest } }),
  });
  const surfaceId = page ? `${page.id}:${path}` : undefined;
  const pageRuns = surfaceId !== undefined ? ran.runs[surfaceId] : undefined;

  const surface = useMemo(() => {
    if (!page) return undefined;
    const own = page.data && typeof page.data === "object" && !Array.isArray(page.data) ? (page.data as Record<string, unknown>) : {};
    const drawn = pageSurface({ ...page, ...(page.theme || !app.theme ? {} : { theme: app.theme }), data: { ...own, app: state, "@route": match!.values, ...(operations ? { "@run": pageRuns ?? {} } : {}) } });
    // A surface per address, so a page's own values start fresh on each record it shows.
    return { ...drawn, surfaceId: `${page.id}:${path}` };
  }, [page, app.theme, state, path, match, operations, pageRuns]);
  // A page's own record: one row, read once for every component on the page and laid at `/@record/page`.
  const functions = useMemo(() => Object.fromEntries(Object.entries(catalog.functions).map(([name, fn]) => [name, fn.implementation])) as Record<string, FunctionImpl>, [catalog]);
  const wanted = page?.record;
  const keyValue = wanted && surface ? resolve(wanted.key?.value, { data: surface.data, scope: "/", functions }) : undefined;
  const toRead = useMemo(
    () => (wanted && typeof wanted.sourceId === "string" && typeof wanted.sql === "string" && typeof wanted.key?.column === "string" ? { sourceId: wanted.sourceId, sql: wanted.sql, key: { column: wanted.key.column, value: keyValue } } : undefined),
    [wanted, keyValue], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const record = useRecord(toRead, readRecord, toRead ? ran.refreshed[toRead.sourceId] : undefined);
  const records = useMemo(() => (record?.row ? { page: record.row } : undefined), [record?.row]);
  const recordProblem = !wanted || record?.row
    ? undefined
    : !toRead
      ? "This page's record is not written as a source, a query and a key, so it cannot be read."
      : record?.status === "missing"
        ? `There is no record at ${path}.`
        : record?.status === "many"
          ? "More than one record has this key, so none is shown."
          : record?.status === "unread"
            ? "This page shows a record, and this app has no way to read one."
            : record?.status === "failed"
              ? "The record could not be read."
              : undefined;

  // What the page holds now, with what a person typed: `matching` reads a component's query from it.
  const typed = useRef<unknown>(undefined);
  drawnNow.current = surface ? { components: surface.components, data: typed.current && (typed.current as { id?: string }).id === surface.surfaceId ? (typed.current as { data: unknown }).data : surface.data } : undefined;

  // A partial run's receipt takes focus when it comes, and gives it back to where the person was when it goes.
  const receiptBox = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const receiptOpen = ran.receipt !== undefined;
  // A receipt is about the page it came from: going to another page takes it away, and its run's `then` is not run.
  const receiptPath = useRef(path);
  useEffect(() => {
    if (receiptPath.current !== path) ran.dismissReceipt();
    receiptPath.current = path;
  }, [path, ran.dismissReceipt]);
  useEffect(() => {
    if (!receiptOpen) return;
    before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    receiptBox.current?.focus();
    return () => {
      if (before.current?.isConnected) before.current.focus();
    };
  }, [receiptOpen]);

  const currentNav = app.nav?.find((item) => item.to === match?.entry.route) ?? app.nav?.filter((item) => item.to !== "/" && path.startsWith(`${item.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  const body: ReactNode = slot ? (
    (slots?.[slot.slot] ?? (
      <MissingSlot name={slot.slot} />
    ))
  ) : surface && recordProblem ? (
    <div className="sf-app-missing" role="alert" data-record={record?.status ?? "unread"}>
      <p>{recordProblem}</p>
      <p>
        <a className="sf-a2-link" href={href("/")} onClick={(event) => (event.preventDefault(), leaveTo("/"))}>
          Go to the start
        </a>
      </p>
    </div>
  ) : surface && wanted && !record?.row ? (
    <p className="sf-app-loading" role="status">
      Reading the record…
    </p>
  ) : surface ? (
    <SurfaceView
      key={surface.surfaceId}
      surface={surface}
      catalog={catalog}
      renderers={renderers}
      themeScope={themeScope}
      imageScope={imageScope}
      resolveImage={resolveImage}
      records={records}
      className={pageClassName?.({ route: match!.entry.route, page: page! })}
      onDataChange={(data) => {
        typed.current = { id: surface.surfaceId, data };
        changeState((data as { app?: unknown } | undefined)?.app);
      }}
      onAction={(action, more) => {
        if (action.name === "navigate" && typeof action.context.to === "string") leaveTo(action.context.to, more?.after === "run" ? { surfaceId: action.surfaceId, componentId: action.sourceComponentId } : undefined, carried(app, action.context));
        else if (!ran.handle(action, more)) onAction?.(action, match!.entry.route);
      }}
    />
  ) : (
    <div className="sf-app-missing" role="alert">
      <p>{`There is no page at ${path}.`}</p>
      <p>
        <a className="sf-a2-link" href={href("/")} onClick={(event) => (event.preventDefault(), leaveTo("/"))}>
          Go to the start
        </a>
      </p>
    </div>
  );

  return (
    <AppLinksContext.Provider value={links}>
     <OperationScope refreshed={ran.refreshed} reread={ran.handle.reread} definition={operations ? ran.handle.definition : undefined} definitions={operationDefinitions} announces={operations ? true : undefined}>
     <UnsavedScope store={unsaved}>
      <div className={["sf-app", "sf-container", className].filter(Boolean).join(" ")} data-has-nav={app.nav?.length ? true : undefined}>
        {app.nav && app.nav.length > 0 && (nav ?? plainNav)({ title: app.title, items: app.nav.map((item) => ({ ...item, href: href(item.to), current: item.to === currentNav?.to })), current: currentNav?.to, go: (to) => leaveTo(to), footer: navFooter })}
        <main ref={main} className="sf-app-main" tabIndex={-1} aria-label={page?.title ?? slot?.title ?? app.title}>
          {ran.receipt && (
            <div ref={receiptBox} className="sf-app-receipt" tabIndex={-1}>
              {(receipt ?? plainReceipt)(ran.receipt)}
            </div>
          )}
          {body}
        </main>
        {operations && (
          <div className="sf-app-live sf-visually-hidden" role="status" aria-live="polite">
            {ran.said}
          </div>
        )}
      </div>
     </UnsavedScope>
     </OperationScope>
    </AppLinksContext.Provider>
  );
}

/**
 * What a partial run skipped, with no components at all: the sentence, the rows left alone by reason (a few keys of
 * each, never a list as long as the run), and a button to go on.
 */
function plainReceipt({ title, message, skipped, done }: RunReceipt): ReactNode {
  return (
    <section className="sf-app-receipt-plain" aria-label={title}>
      <p>{message}</p>
      {skipped.length > 0 && (
        <ul>
          {skippedByReason(skipped).map((group) => (
            <li key={group.reason}>{`${group.reason.replace(/[.]$/, "")} (${group.count}): ${group.keys.join(", ")}${group.more ? `, and ${group.more} more` : ""}`}</li>
          ))}
        </ul>
      )}
      <button type="button" onClick={done}>
        Continue
      </button>
    </section>
  );
}

/** The navigation with no components at all: a labelled list of links, the current one marked. */
function plainNav({ title, items, go, footer }: AppNavProps): ReactNode {
  return (
    <nav className="sf-app-nav" aria-label={title}>
      <ul>
        {items.map((item) => (
          <li key={item.to}>
            <a
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              onClick={(event) => {
                // A modified click opens the link the browser's way (a new tab), as any link does.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                go(item.to);
              }}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
      {footer}
    </nav>
  );
}

function hashLocation(): string {
  if (typeof window === "undefined") return "/";
  const path = window.location.hash.replace(/^#/, "");
  return path.startsWith("/") ? path : "/";
}

/**
 * The app's location in the address's hash ("#/orders/A-1"), for a React host with no router of its own: give
 * `location`, `onNavigate` and `href` to `AppView`. Back, Forward and a shared link work, and no server routes are
 * needed.
 */
export function useHashLocation(): Pick<AppViewProps, "location" | "onNavigate" | "href"> {
  const [location, setLocation] = useState(hashLocation);
  useEffect(() => {
    const follow = () => setLocation(hashLocation());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const onNavigate = useCallback((path: string, how?: { replace?: boolean }) => {
    if (how?.replace) {
      window.history.replaceState(window.history.state, "", `#${path}`);
      setLocation(path);
    } else window.location.hash = path;
  }, []);
  return { location, onNavigate, href: (path) => `#${path}` };
}
