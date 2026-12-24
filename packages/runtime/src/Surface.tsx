import { Component, type ComponentType, type ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { INSPECT_COMPONENT, INSPECT_MARK, INSPECT_POINTED, type Recorder, type TraceScope, diffJson, newHolder, newSpanId, newTraceId, plain, recordMessage } from "@surfaces-ui/trace";
import { TraceScopeProvider, useRecorder } from "@surfaces-ui/trace/react";
import type { ThemeRequest } from "@surfaces-ui/tokens";
import { type Catalog, type ValidationIssue, contractSchema, eventContextSchema, isComponentIssue, isThemeIssue } from "@surfaces-ui/document";
import { RUN_THEN, expandMeasures, figureDisagreements, isCall, measureIssues } from "@surfaces-ui/document";
import { type ActionFollowUp, SurfaceRuns } from "./operations.js";
import { RECORD_SCOPE, RecordSlots } from "./records.js";
import { A2UI_VERSION, type Action, type ChildList, type FunctionImpl, absolutePath, conditionHolds, getPath, holdsNothing, resolve, setPath } from "@surfaces-ui/document";
import { type Surface, type SurfaceAction, type SurfaceComponent, SurfaceError, type SurfaceMessage, type Surfaces, applyMessage, upgradeSurface } from "@surfaces-ui/document";
import { upgradeMessage } from "@surfaces-ui/document";

/** What a component renderer receives. */
export interface RenderProps {
  /** The component's props with bindings and function calls replaced by values. */
  props: Record<string, unknown>;
  /** The component exactly as the agent sent it. */
  component: SurfaceComponent;
  /** True while a component holds nothing yet: only text is shown in it, and a component that reads data waits on `visibleWhen`. A layout gives such a region no room of its own. */
  idle?(id: unknown): boolean;
  /** Another component of the surface as the agent sent it, by ID (a layout looking at its children). */
  peer?(id: unknown): SurfaceComponent | undefined;
  /** Renders one child by ID. */
  child(id: unknown): ReactNode;
  /** Renders a child list, including a template repeated over a data list. */
  children(list: unknown): ReactNode[];
  /**
   * Renders one child once for each row given, a row being plain values by
   * name: inside it a relative path (`{ "@path": "author" }`) reads the
   * row. The rows are not put in the surface's data model, so they are
   * never sent to an agent; what a control in a row sends is the context its
   * action declares.
   */
  rows(id: unknown, rows: Record<string, unknown>[]): ReactNode[];
  /**
   * Runs an action declared on this component. `extra` adds what the person
   * did (the option chosen, the SQL run) to the event's context.
   */
  dispatch(action: unknown, extra?: Record<string, unknown>): void;
  /**
   * Writes a value into this surface's data model, as an input does while a
   * person types. `target` is a binding (`{ path }`) or a path; relative
   * paths resolve against the current item. The write stays in this view
   * (reported through `onDataChange`); nothing is sent to the agent until a
   * control sends an event.
   */
  setData(target: unknown, value: unknown): void;
  /**
   * Reads a value from the data this component reads, at a binding (`{ "@path" }`) or a path: for a renderer that
   * keeps something at a place its component does not name in a prop (a record form's draft, at a default path).
   */
  getData(target: unknown): unknown;
  /**
   * Reports how a person left this component's controls (sorts, filters,
   * columns, view), in the shape of its catalog props, so the host can keep
   * it and give it to the agent. An agent sets the same props to change them.
   */
  reportControls(state: Record<string, unknown>): void;
  /**
   * Tells the host something a person did in this component (added a view,
   * changed a field, clicked a bar), for the agent's context on its next
   * turn. Unlike `dispatch`, it starts no turn and needs no `action`.
   */
  reportContext(note: SurfaceNote): void;
}

/** Something a person did in a component, for an agent's context. */
export interface SurfaceNote {
  /** A dotted word: "view.added", "filter.changed". */
  kind: string;
  /** The same in a sentence. */
  summary: string;
  /** What it was about, as plain data. */
  subject?: Record<string, unknown>;
}

export type ComponentRenderer = (props: RenderProps) => ReactNode;

export interface SurfaceProblem {
  /**
   * CONTRACT_FAILED: an event did not match what the agent said it expects; it was not sent.
   * RENDER_FAILED: a component threw while it was being drawn; a notice is shown in its place.
   */
  code: "VALIDATION_FAILED" | "UNKNOWN_SURFACE" | "INVALID_MESSAGE" | "SURFACE_EXISTS" | "UNDECLARED_EVENT" | "CONTRACT_FAILED" | "RENDER_FAILED";
  surfaceId: string;
  path: string;
  message: string;
}

export interface SurfaceViewProps {
  surface: Surface;
  catalog: Catalog;
  /** React implementation for each catalog component. */
  renderers: Record<string, ComponentRenderer>;
  /**
   * Called when a person uses a control that sends an event to the agent. `more` comes with an action that has
   * something to run later in this surface (`run`'s `then`): whoever handles the action calls it when it is done.
   */
  onAction?(action: SurfaceAction, more?: ActionFollowUp): void;
  /** Called when the agent sent something the catalog does not allow. */
  onProblem?(problem: SurfaceProblem): void;
  /** Called with the whole data model after a person changes it through an input. */
  onDataChange?(data: unknown): void;
  /** Called when a person changes a component's controls, with its id and the control props now in force. */
  onControlsChange?(componentId: string, state: Record<string, unknown>): void;
  /**
   * Told what a person does in the surface as they do it: a note per
   * action, with the component it happened in. Keep them and send them with
   * the agent's next turn (`SurfaceState.activity`); `useChat` does. Nothing
   * is sent to the agent by this alone.
   */
  onContext?(componentId: string, note: SurfaceNote): void;
  /**
   * For an editor: wraps each drawn component in the editor's own frame (a
   * handle to drag it by, an outline). It is given the component as the agent
   * sent it and what was drawn, and returns what to put in its place. It
   * changes nothing about the surface: the checks, the data and the events
   * are the same with or without it.
   */
  frame?(component: SurfaceComponent, drawn: ReactNode): ReactNode;
  /**
   * The one way a host says how an image is drawn in this surface: turns the name an agent used (`Image`'s `src`, or
   * `![alt](src)` in a `Markdown`) into the address to load, or returns nothing, and the description is shown instead.
   * Nothing an agent wrote is ever loaded as written. A renderer reads it with `useImageResolver`; a component library
   * with a provider of its own is handed it through `imageScope`.
   */
  resolveImage?: ImageResolver;
  /**
   * Draws a surface in the look it asked for (`surface.theme`, a `ThemeRequest`), inside the surface only. The runtime
   * has no theme of its own: with no `themeScope` the request is left alone and the surface is drawn in the host's look.
   */
  themeScope?: ComponentType<ThemeScopeProps>;
  /**
   * This surface fills the page: the document behind it takes the surface's theme ground (and colour scheme) in place of
   * the host's, so no strip of the host's own ground shows around a dark or tinted page. Passed to `themeScope` as
   * `paintDocument`; without a `themeScope` it does nothing.
   */
  documentGround?: boolean;
  /** Hands `resolveImage` to a component library's own image provider, for components that ask it and not `useImageResolver`. */
  imageScope?: ComponentType<ImageScopeProps>;
  /**
   * What to draw in place of a component that is waiting for an answer: its `visibleWhen` names a path that holds
   * nothing yet (no `equals`, `in` or `empty: true`: a choice that depends on one made above it). Given the
   * component and the surface; return nothing to draw nothing, which is what every other `visibleWhen` does.
   */
  waiting?(component: SurfaceComponent, surface: Surface): ReactNode;
  /**
   * Records the host read for this surface, by name: each is laid at `/@record/<name>` in the data the components
   * read (a page's own record is `page`), and nowhere else. They are not part of the surface's data: `onDataChange`
   * never reports them, an action's `dataModel` never holds them, and nothing can write them.
   */
  records?: Readonly<Record<string, unknown>>;
  /**
   * The person looking is the page's author (an editor, a workbench), not its reader. A component then shows what is
   * for an author in place: a chart's advice on how to draw it better. Left out, a reader sees only what they need to
   * trust what they read, and the same advice goes to the agent as a note (`onContext`, kind `advice.*`).
   */
  authoring?: boolean;
  className?: string;
}

/** Turns the name an agent used for an image into the address to load; nothing when it may not be loaded. */
export type ImageResolver = (src: string) => string | undefined;

export interface ThemeScopeProps {
  /** What the surface asked for. `applyThemeRequest` (`@surfaces-ui/tokens`) turns it into a theme and the reasons it could not. */
  request: ThemeRequest;
  /**
   * Tells the agent what in the request could not be applied (kind `advice.theme`). The reader is told nothing: the
   * surface is drawn with the rest of what was asked.
   */
  onNote?(note: SurfaceNote): void;
  /** `SurfaceView`'s `documentGround`: paint the document behind the surface with the theme's ground. */
  paintDocument?: boolean;
  children: ReactNode;
}

export interface ImageScopeProps {
  resolve: ImageResolver;
  children: ReactNode;
}

const Images = createContext<ImageResolver | undefined>(undefined);
const Authoring = createContext(false);

/** True in a surface whose viewer is its author (`SurfaceView`'s `authoring`): a renderer then shows advice for an author in place. */
export function useAuthoring(): boolean {
  return useContext(Authoring);
}

/** How an image is resolved in the surface a renderer is drawn in (`SurfaceView`'s `resolveImage`); nothing when no host gave one. */
export function useImageResolver(): ImageResolver | undefined {
  return useContext(Images);
}

const Depth = createContext(0);

/** What one drawn input says about itself. */
interface InputStanding {
  label: string;
  /** What is wrong with its value now, whether or not the person has been told yet. */
  problem?: string;
  element: HTMLElement | null;
}

/** The inputs drawn in one view, by component id, so a Button can wait for them (`requires`). Nothing here leaves the view. */
class InputsStore {
  fields = new Map<string, InputStanding>();
  /** The ids some Button waits for (`requires`): the page treats each as required, marked or not. */
  required = new Set<string>();
  /** Inputs told to say what is wrong although the person has not left them: a Button waiting on them was pressed. */
  shown = new Set<string>();
  version = 0;
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  read = () => this.version;
  private changed() {
    this.version++;
    for (const listener of [...this.listeners]) listener();
  }
  set(id: string, standing: InputStanding) {
    const before = this.fields.get(id);
    this.fields.set(id, standing);
    if (!before || before.problem !== standing.problem || before.label !== standing.label) this.changed();
  }
  remove(id: string, element: HTMLElement | null) {
    // Another input drawn under the same id since (a row of a list) keeps its place.
    if (this.fields.get(id)?.element !== element) return;
    this.fields.delete(id);
    this.changed();
  }
  show(ids: string[]) {
    for (const id of ids) this.shown.add(id);
    this.changed();
  }
  /** The input starts again: its value was put there by the app (a `setValue`), not by the person. */
  hide(id: string) {
    if (this.shown.delete(id)) this.changed();
  }
}

const Inputs = createContext<InputsStore | undefined>(undefined);
const Advice = createContext<(summary: string) => void>(() => {});

/** For a part that cannot be drawn: tells the agent why (a note for its next turn); the reader is shown a plain line and never this. */
export function useAdvice(): (summary: string) => void {
  return useContext(Advice);
}
const NO_INPUTS = { subscribe: () => () => {}, read: () => 0 };

/**
 * For an input's renderer: tells the surface whether its value is in order (`problem` is what is wrong, or nothing),
 * so a Button that names it in `requires` can wait for it. `shown` turns true once such a Button was pressed while it
 * was not, which is when the input says what is wrong even if the person never visited it. Put `ref` on the
 * input's own element, so focus can be moved to it. Call `restart` when the app, not the person, put a new value
 * there (a `setValue` that clears a box after a run): the input says nothing until the person is told again.
 */
export function useInputCheck(id: string, label: string, problem: string | undefined): { shown: boolean; ref(element: HTMLElement | null): void; restart(): void } {
  const store = useContext(Inputs);
  const element = useRef<HTMLElement | null>(null);
  useSyncExternalStore(store?.subscribe ?? NO_INPUTS.subscribe, store?.read ?? NO_INPUTS.read, NO_INPUTS.read);
  useEffect(() => {
    if (!store) return;
    const held = element.current;
    store.set(id, { label, problem, element: held });
    return () => store.remove(id, held);
  }, [store, id, label, problem]);
  const ref = useCallback((node: HTMLElement | null) => {
    element.current = node;
  }, []);
  const restart = useCallback(() => store?.hide(id), [store, id]);
  return { shown: store?.shown.has(id) ?? false, ref, restart };
}

/** For an input's renderer: whether a Button on the surface waits for it, which makes it required whether or not it says so. */
export function useNamedRequired(id: string): boolean {
  return useContext(Inputs)?.required.has(id) ?? false;
}

/**
 * For a control's renderer: the inputs among `ids` that are drawn and not in order, in the order given. `show()` has
 * each of them say what is wrong and moves focus to the first. An id that names no drawn input (it is not shown, or
 * is not an input) is not waited for.
 */
export function useRequiredInputs(ids: unknown): { waiting: { id: string; label: string; problem: string }[]; show(): void } {
  const store = useContext(Inputs);
  useSyncExternalStore(store?.subscribe ?? NO_INPUTS.subscribe, store?.read ?? NO_INPUTS.read, NO_INPUTS.read);
  const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  const waiting = list.flatMap((id) => {
    const standing = store?.fields.get(id);
    return standing?.problem ? [{ id, label: standing.label, problem: standing.problem }] : [];
  });
  return {
    waiting,
    show: () => {
      if (!store || waiting.length === 0) return;
      store.show(waiting.map((field) => field.id));
      const first = store.fields.get(waiting[0]!.id)?.element;
      // An input; or for a component that holds a choice (marked `data-choice`) its first control in order: a row, a chip, a cell.
      first?.querySelector<HTMLElement>(first.hasAttribute("data-choice") ? PRESSABLE : "input, select, textarea")?.focus();
    },
  };
}

/** Runs one renderer as a component of its own, so renderers may use hooks. */
function Rendered({ render, args }: { render: ComponentRenderer; args: RenderProps }) {
  return render(args);
}
const MAX_DEPTH = 48;
/** Where a row of a query sits in the copy of the data model its template reads. Never in the surface's own data. */
const ROWS_SCOPE = "@rows";
/** What can take keyboard focus, for moving it when a control the person used is taken away. */
const FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
/** The first thing to press in a component that holds a choice, when it has no input: a row, a chip, a segment, a grid's cell. */
const PRESSABLE = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [role="option"], [role="radio"], [tabindex="0"]';
/** What a step of a form says it is, so focus can go to it when it is shown (and a screen reader reads where it is). */
const HEADINGS = "h1, h2, h3, h4, h5, h6";

/**
 * A whole surface as the one `createSurface` message that would draw it. For dev tools: a surface that was not
 * built from recorded messages (a saved page, a restored conversation) is recorded this way, so it can be drawn again.
 */
export function surfaceSnapshot(surface: Surface): SurfaceMessage {
  const { surfaceId, catalogId, sendDataModel, metadata } = surface;
  return { version: A2UI_VERSION, createSurface: { surfaceId, catalogId, ...(sendDataModel ? { sendDataModel } : {}), components: Object.values(surface.components), dataModel: surface.data, ...(metadata ? { metadata } : {}) } };
}

/**
 * Keeps one component that throws while it is drawn from taking the rest of
 * the surface, or the page, with it: the usual notice is shown in its place
 * and the failure is reported. A component sent again is tried again.
 */
class ComponentBoundary extends Component<{ label: string; component: SurfaceComponent; onError(error: Error): void; children: ReactNode }, { failed?: string; of?: SurfaceComponent }> {
  override state: { failed?: string; of?: SurfaceComponent } = {};
  static getDerivedStateFromError(error: unknown) {
    return { failed: error instanceof Error ? error.message : String(error) };
  }
  static getDerivedStateFromProps(props: { component: SurfaceComponent }, state: { failed?: string; of?: SurfaceComponent }) {
    // The agent sent the component again: forget the failure and draw it.
    if (state.of === props.component) return null;
    return { of: props.component, ...(state.of ? { failed: undefined } : {}) };
  }
  override componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  override render() {
    return this.state.failed !== undefined ? <Notice text={`${this.props.label} could not be drawn: ${this.state.failed}`} /> : this.props.children;
  }
}

/** With a recorder above: records that a component was drawn, once, and makes what it does (its service calls) children of it. */
function Drawn({ recorder, scope, held, surfaceKey, kind, children }: { recorder: Recorder; scope: TraceScope; held: HeldScopes; surfaceKey: string; kind: string; children: ReactNode }) {
  return (
    <TraceScopeProvider scope={scope}>
      <DrawnMark recorder={recorder} scope={scope} held={held} surfaceKey={surfaceKey} kind={kind} />
      <InspectMark recorder={recorder} surfaceKey={surfaceKey} componentId={scope.componentId} />
      {children}
    </TraceScopeProvider>
  );
}

/** Draws nothing. It sits before the component so that its effect, which records the component, runs before the component's own. */
function DrawnMark({ recorder, scope, held, surfaceKey, kind }: { recorder: Recorder; scope: TraceScope; held: HeldScopes; surfaceKey: string; kind: string }) {
  useEffect(() => {
    // A scope's span is the id of its one event, so whether it was recorded is kept with the scope and not with this
    // mark: a component that is mounted again under the same scope (a frame put around it, an effect run twice) is
    // not recorded twice, which would put two events with one id in the log.
    const place = held.places.get(scope);
    if (place !== undefined) held.scopes.set(place, scope);
    if (!held.recorded.has(scope)) {
      held.recorded.add(scope);
      recorder.record({ kind: "component", name: `${kind} "${scope.componentId}"`, spanId: scope.spanId, detail: { component: kind } }, { traceId: scope.traceId, spanId: recorder.surfaceScope(surfaceKey)?.spanId, surfaceId: scope.surfaceId, componentId: scope.componentId });
    }
    // Once the component is gone its scope is let go, so one drawn there later is a new span and is recorded again.
    return () => {
      if (place !== undefined && held.scopes.get(place) === scope) held.scopes.delete(place);
    };
  }, [recorder, scope, held, surfaceKey, kind]);
  return null;
}

/** The scopes a view holds for what it draws: by place, the place of each, and which have been recorded as drawn. */
interface HeldScopes {
  scopes: Map<string, TraceScope>;
  places: WeakMap<TraceScope, string>;
  recorded: WeakSet<TraceScope>;
}

/**
 * Draws nothing until a tool points at this component, or a person is picking one on the page. Then it puts one
 * hidden, empty `template` before it, so the tool can find the component's element (the next element) without the
 * component being wrapped. A `template` is allowed wherever an element is, takes no room and is not a flex or grid item.
 */
function InspectMark({ recorder, surfaceKey, componentId }: { recorder: Recorder; surfaceKey: string; componentId: string | undefined }) {
  const standing = () => {
    const target = recorder.inspected();
    if (target !== undefined && target.surfaceKey === surfaceKey && target.componentId === componentId) return 2;
    return recorder.picking() ? 1 : 0;
  };
  const state = useSyncExternalStore(recorder.onInspect, standing, () => 0);
  if (state === 0 || componentId === undefined) return null;
  return <template {...{ [INSPECT_MARK]: surfaceKey, [INSPECT_COMPONENT]: componentId, ...(state === 2 ? { [INSPECT_POINTED]: "" } : {}) }} />;
}

/**
 * Draws one A2UI surface with a catalog's components. Every component is
 * checked against the catalog before it is drawn; anything unknown or
 * malformed is shown as a small notice instead of being rendered, so agent
 * output can never introduce markup or behaviour the catalog does not define.
 */
export function SurfaceView({ surface: given, catalog, renderers, onAction, onProblem, onDataChange, onControlsChange, onContext, frame, resolveImage, themeScope: ThemeScope, documentGround, imageScope: ImageScope, waiting, records, authoring, className }: SurfaceViewProps) {
  // A surface kept before the move to A2UI v1.0 is read in its current form; a current one is used as it is.
  const surface = useMemo(() => upgradeSurface(given), [given]);
  // Dev tools: with a recorder above, what this view does is recorded. Without one, none of this runs.
  const recorder = useRecorder();
  const viewId = useRef<string | undefined>(undefined);
  const viewTrace = useRef<string | undefined>(undefined);
  // A surface built from messages is known to the recorder by its host's key; one handed over whole is recorded here.
  const tagged = recorder?.keyOf(given);
  const traceKey = recorder ? (tagged ?? `${(viewId.current ??= newHolder("v"))}:${surface.surfaceId}`) : undefined;
  const snapshot = useRef("");
  useLayoutEffect(() => {
    if (!recorder || tagged !== undefined || traceKey === undefined) return;
    const raw = surfaceSnapshot(surface);
    const text = JSON.stringify(plain(raw));
    if (text === snapshot.current) return;
    snapshot.current = text;
    recordMessage(recorder, { format: "surface", key: traceKey, raw, snapshot: true, name: "surface" }, { traceId: (viewTrace.current ??= newTraceId()) });
  }, [recorder, tagged, traceKey, surface]);
  const held = useRef<HeldScopes>({ scopes: new Map(), places: new WeakMap(), recorded: new WeakSet() });
  // One scope for each component drawn: its place, its id and its kind, so another kind under the same id is another span.
  const scopeOf = (id: string, place: string, kind: string): TraceScope | undefined => {
    if (!recorder || traceKey === undefined) return undefined;
    const key = `${traceKey}|${place}|${id}|${kind}`;
    let scope = held.current.scopes.get(key);
    if (!scope) {
      const built = tagged !== undefined;
      let trace: string | undefined;
      scope = {
        spanId: newSpanId(),
        surfaceId: traceKey,
        componentId: id,
        // Found when first needed, which is after the messages that built the surface have been recorded: the trace that drew it.
        get traceId() {
          return (trace ??= (built ? recorder.surfaceScope(traceKey)?.traceId : undefined) ?? (viewTrace.current ??= newTraceId()));
        },
      };
      held.current.scopes.set(key, scope);
      held.current.places.set(scope, key);
    }
    return scope;
  };
  const lastControls = useRef(new Map<string, string>());
  // Problems found while drawing are recorded once drawing is done.
  const found = useRef<{ problem: SurfaceProblem; scope?: TraceScope }[]>([]);
  const recordProblem = (problem: SurfaceProblem, scope?: TraceScope) =>
    recorder?.record({ kind: "problem", name: problem.code, status: "error", surfaceId: traceKey, detail: { code: problem.code, path: problem.path, message: problem.message } }, scope ?? (traceKey !== undefined ? recorder.surfaceScope(traceKey) : undefined));
  useEffect(() => {
    for (const { problem, scope } of found.current.splice(0)) recordProblem(problem, scope);
  });
  const report = (problem: SurfaceProblem, scope?: TraceScope, drawing = false) => {
    if (recorder && drawing) found.current.push({ problem, scope });
    else recordProblem(problem, scope);
    onProblem?.(problem);
  };
  const controlsReported = useRef(onControlsChange);
  controlsReported.current = onControlsChange;
  const contextReported = useRef(onContext);
  contextReported.current = onContext;
  // The agent's contract, compiled once per surface.
  const contracts = useMemo(() => {
    const out = new Map<string, ReturnType<typeof contractSchema>>();
    for (const [event, schema] of Object.entries(surface.expects ?? {})) out.set(event, contractSchema(schema));
    return out;
  }, [surface.expects]);
  // What a person typed, kept as writes over the agent's data model so a
  // later updateDataModel from the agent does not wipe a half-filled form.
  const [writes, setWrites] = useState<{ surfaceId: string; values: [string, unknown][] }>({ surfaceId: surface.surfaceId, values: [] });
  const local = writes.surfaceId === surface.surfaceId ? writes.values : [];
  const data = useMemo(() => local.reduce<unknown>((model, [path, value]) => setPath(model, path, value), surface.data), [surface.data, local]);
  // Records are laid into a copy of the data that only this view's components read: the host's (`records`) and those
  // a component read itself (`useRecordSlot`). `data`, which is what is reported and sent, never holds them.
  const [slots, setSlots] = useState<Record<string, unknown>>({});
  const laySlot = useCallback((componentId: string, row: Record<string, unknown> | undefined) => {
    setSlots((current) => {
      if (row === undefined) {
        if (!Object.hasOwn(current, componentId)) return current;
        const { [componentId]: _gone, ...rest } = current;
        return rest;
      }
      return current[componentId] === row ? current : { ...current, [componentId]: row };
    });
  }, []);
  const shown = useMemo(() => (records || Object.keys(slots).length > 0 ? setPath(data, `/${RECORD_SCOPE}`, { ...slots, ...records }) : data), [data, records, slots]);
  const reported = useRef(onDataChange);
  reported.current = onDataChange;
  const changed = useRef(false);
  useEffect(() => {
    if (changed.current) reported.current?.(data);
    changed.current = false;
  }, [data]);
  const write = useCallback(
    (path: string, value: unknown, scope?: TraceScope) => {
      // How an operation went is the shell's to say: nothing a person or a page does writes it.
      if (path === "/@run" || path.startsWith("/@run/")) return;
      // A record is read, never written: what a person changes is a draft, somewhere else.
      if (path === `/${RECORD_SCOPE}` || path.startsWith(`/${RECORD_SCOPE}/`)) return;
      recorder?.record({ kind: "state", name: "data.write", surfaceId: traceKey, detail: { path, value } }, scope);
      changed.current = true;
      setWrites((previous) => {
        const values = previous.surfaceId === surface.surfaceId ? previous.values.filter(([p]) => p !== path && !p.startsWith(`${path}/`)) : [];
        return { surfaceId: surface.surfaceId, values: [...values, [path, value]] };
      });
    },
    [surface.surfaceId, recorder, traceKey],
  );
  // A `setValue` can take away the control that ran it (a form's Next button, when its step is hidden). Focus then
  // goes to the heading that write showed, made focusable for it (`tabindex="-1"`), so a screen reader hears where it
  // is; with no new heading, to the first control it showed, or the first in the surface; never to the page (WCAG 2.4.3).
  const surfaceBox = useRef<HTMLDivElement | null>(null);
  const actedFrom = useRef<{ element: Element; before: Set<Element>; headings: Set<Element> } | undefined>(undefined);
  useLayoutEffect(() => {
    const acted = actedFrom.current;
    const box = surfaceBox.current;
    if (!acted || !box) return;
    actedFrom.current = undefined;
    if (acted.element.isConnected) return;
    const heading = [...box.querySelectorAll<HTMLElement>(HEADINGS)].find((one) => !acted.headings.has(one));
    if (heading) {
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus();
      return;
    }
    const controls = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const target = controls.find((control) => !acted.before.has(control)) ?? controls[0];
    if (target) target.focus();
    else {
      box.tabIndex = -1;
      box.focus();
    }
  }, [data]);
  const functions = useMemo(
    () => Object.fromEntries(Object.entries(catalog.functions).map(([name, fn]) => [name, fn.implementation])) as Record<string, FunctionImpl>,
    [catalog],
  );
  // The measures the data model defines: a component that names one is checked and drawn as what it says.
  const measures = getPath(shown, "/measures");
  const checked = useMemo(() => new Map<SurfaceComponent, { issues: ValidationIssue[]; drawn: SurfaceComponent }>(), [catalog, measures]); // eslint-disable-line react-hooks/exhaustive-deps
  // What an action said should follow it (`run`'s `then`), run when its handler says so, over the data as it is then.
  const sent = useRef(onAction);
  sent.current = onAction;
  const later = useRef<(id: string, scope: string, call: unknown, laid?: Record<string, unknown>) => void>(() => {});
  later.current = (id, scope, call, laid) => {
    if (!isCall(call) || !RUN_THEN.includes(call["@call"]) || !Object.hasOwn(catalog.functions, call["@call"]) || !catalog.functions[call["@call"]]!.action) return;
    const model = Object.entries(laid ?? {}).reduce<unknown>((current, [pointer, value]) => setPath(current, pointer, value), shown);
    resolve(call, {
      data: model,
      scope,
      functions,
      act: {
        write: (path, value) => write(absolutePath(path, scope), value),
        send: (name, context) => {
          recorder?.record({ kind: "event", name, status: sent.current ? "ok" : "warning", detail: { type: "action", context, contract: "none", sent: !!sent.current, after: "run" } }, traceKey !== undefined ? recorder.surfaceScope(traceKey) : undefined);
          sent.current?.({ name, surfaceId: surface.surfaceId, sourceComponentId: id, timestamp: new Date().toISOString(), context }, { after: "run" });
        },
      },
    });
  };
  const runs = useMemo(() => {
    const states = getPath(data, "/@run");
    return { surfaceId: surface.surfaceId, states: states !== null && typeof states === "object" && !Array.isArray(states) ? (states as Record<string, unknown>) : {} };
  }, [data, surface.surfaceId]);
  const inputs = useMemo(() => new InputsStore(), []);
  const surfaceId = surface.surfaceId;
  const advise = useCallback((summary: string) => contextReported.current?.(surfaceId, { kind: "advice.surface", summary: `Advice, not an error (the reader does not see it): ${summary}`.slice(0, 400) }), [surfaceId]);
  // Two figures that carry one name and are worked out differently go to the agent as advice, once each; the reader sees nothing.
  const disagreements = useMemo(() => figureDisagreements(Object.values(surface.components), shown, catalog), [surface.components, catalog, measures]); // eslint-disable-line react-hooks/exhaustive-deps
  const toldFigures = useRef(new Set<string>());
  useEffect(() => {
    for (const note of disagreements) {
      if (toldFigures.current.has(note)) continue;
      toldFigures.current.add(note);
      advise(note);
    }
  }, [disagreements, advise]);
  inputs.required = useMemo(() => new Set(Object.values(surface.components).flatMap((c) => (Array.isArray((c as Record<string, unknown>).requires) ? ((c as Record<string, unknown>).requires as unknown[]).filter((id): id is string => typeof id === "string") : []))), [surface.components]);

  // `model` is the data a component reads: the surface's, or for a row of a query the same with that row laid in at its scope.
  const node = (id: unknown, scope: string, trail: string[], model: unknown = shown): ReactNode => {
    if (typeof id !== "string") return null;
    const given = Object.hasOwn(surface.components, id) ? surface.components[id] : undefined;
    // A child that has not arrived yet is normal while a surface streams in.
    if (!given) return null;
    if (trail.includes(id) || trail.length > MAX_DEPTH) return <Notice key={id} text={`"${id}" contains itself.`} />;
    const traced = scopeOf(id, scope, given.component);

    let known = checked.get(given);
    if (!known) {
      const expanded = expandMeasures(given, catalog.components[given.component]?.measures, shown);
      known = { issues: [...expanded.issues, ...catalog.validateComponent(expanded.component)], drawn: expanded.component };
      checked.set(given, known);
      for (const issue of known.issues) report({ code: "VALIDATION_FAILED", surfaceId: surface.surfaceId, path: `/${id}${issue.path}`, message: issue.message }, traced, true);
    }
    const { issues, drawn: component } = known;
    const render = Object.hasOwn(renderers, component.component) ? renderers[component.component] : undefined;
    if (issues.length > 0 || !render) {
      return <Notice key={id} text={issues[0] ? `${component.component} "${id}": ${issues[0].path} ${issues[0].message}` : `No renderer for ${component.component}.`} />;
    }

    // Not shown until the data model holds what it waits for. It is still checked above, so a mistake in it is reported.
    if (component.visibleWhen !== undefined && !conditionHolds(component.visibleWhen, model, scope)) {
      const when = component.visibleWhen as { equals?: unknown; in?: unknown; empty?: unknown };
      return waiting && when.equals === undefined && when.in === undefined && when.empty !== true ? waiting(component, surface) : null;
    }

    const context = { data: model, scope, functions };
    // The envelope keys (`@catalogId`, `@accessibility`, `@metadata`) are not props: a renderer never receives them and nothing in them is resolved.
    const { id: _id, component: _name, action: _action, child: _child, children: _children, visibleWhen: _when, ...own } = component;
    const rest = Object.fromEntries(Object.entries(own).filter(([key]) => !key.startsWith("@")));
    const next = [...trail, id];
    // `via` is given only by an action function's own `send`: its context is already values, and `then` is what follows.
    // It answers whether the action went ahead: false only when the surface's contract refused the event.
    const dispatch = (declared: unknown, extra?: Record<string, unknown>, via?: { then?: unknown }): boolean => {
      const action = declared as Action | undefined;
      if (!action) return false;
      // Both together: the event goes first, through every check an event has, and the call runs unless it was refused,
      // so nothing is shown as done that was not sent. Both read the data as it was when the control was pressed.
      if ("event" in action && action.functionCall) {
        const { functionCall, ...eventOnly } = action;
        if (!dispatch(eventOnly, extra)) return false;
        return dispatch({ functionCall }, extra);
      }
      if (!("event" in action)) {
        const fn = Object.hasOwn(catalog.functions, action.functionCall["@call"]) ? catalog.functions[action.functionCall["@call"]] : undefined;
        // Only functions marked as actions may run from a control, and only they are given what an action may do.
        if (fn?.action) {
          const act = {
            write: (path: string, value: unknown) => {
              const focused = typeof document === "undefined" ? null : document.activeElement;
              const box = surfaceBox.current;
              if (focused && box?.contains(focused)) actedFrom.current = { element: focused, before: new Set(box.querySelectorAll(FOCUSABLE)), headings: new Set(box.querySelectorAll(HEADINGS)) };
              setData(path, value);
            },
            send: (event: string, context: Record<string, unknown>, then?: unknown) => dispatch({ event: { name: event, context: context as never } }, undefined, { then }),
          };
          // What the component adds (a row's key, a clicked value) is read at /@event, so a call can pass it on.
          resolve(action.functionCall, { ...context, ...(extra ? { data: setPath(model, "/@event", extra) } : {}), act });
        }
        return true;
      }
      const declared_ = catalog.components[component.component]?.events;
      if (declared_ && extra) {
        const allowed = new Set(Object.values(declared_).flatMap((event) => Object.keys(event.context ?? {})));
        for (const key of Object.keys(extra)) {
          if (!allowed.has(key)) report({ code: "UNDECLARED_EVENT", surfaceId: surface.surfaceId, path: `/${id}`, message: `${component.component} sent "${key}", which its catalog entry does not declare.` }, traced);
        }
        // What the component adds must have the types its catalog entry publishes.
        const fits = Object.values(declared_).some((event) => eventContextSchema(event).safeParse(extra).success);
        if (!fits) report({ code: "UNDECLARED_EVENT", surfaceId: surface.surfaceId, path: `/${id}`, message: `${component.component} sent values that do not match its catalog entry's event types.` }, traced);
      }
      const name = action.event.name;
      const userMessage = action.event.userMessage === undefined ? undefined : resolve(action.event.userMessage, context);
      // What a function sent is values already: reading it again as bindings would let a value pass for one.
      const full = via ? { ...(action.event.context as Record<string, unknown>) } : { ...((resolve(action.event.context ?? {}, context) ?? {}) as Record<string, unknown>), ...extra };
      // An operation's arguments are a person's values: a trace holds which operation, never what it was given.
      const traced_ = name === "run" && via ? { operation: full.operation, ...(full.matching !== undefined ? { matching: full.matching } : {}) } : full;
      // The agent's own contract for this event: an event that does not match is not sent, and the agent is told why.
      const contract = contracts.get(name);
      if (contract) {
        const result = "error" in contract ? undefined : contract.schema.safeParse(full);
        if (!result || !result.success) {
          const detail = !result ? "error" in contract ? contract.error : "" : result.error.issues.map((i) => `${i.path.join("/") || "context"}: ${i.message}`).join("; ");
          recorder?.record({ kind: "event", name, status: "error", detail: { type: "action", context: traced_, contract: "failed", reason: detail, sent: false } }, traced);
          report({ code: "CONTRACT_FAILED", surfaceId: surface.surfaceId, path: `/${id}`, message: `"${name}" was not sent: it does not match what the agent expects. ${detail}` }, traced);
          return false;
        }
      }
      recorder?.record({ kind: "event", name, status: onAction ? "ok" : "warning", detail: { type: "action", context: traced_, contract: contract ? "passed" : "none", sent: !!onAction, ...(typeof userMessage === "string" && userMessage ? { userMessage } : {}) } }, traced);
      const then = via?.then;
      onAction?.(
        {
          name,
          surfaceId: surface.surfaceId,
          sourceComponentId: id,
          timestamp: new Date().toISOString(),
          context: full,
          ...(typeof userMessage === "string" && userMessage ? { userMessage } : {}),
          ...(surface.sendDataModel ? { dataModel: data } : {}),
        },
        ...(isCall(then) ? [{ then: (laid?: Record<string, unknown>) => later.current(id, scope, then, laid) }] : []),
      );
      return true;
    };
    const setData = (target: unknown, value: unknown) => {
      const path = typeof target === "string" ? target : target && typeof target === "object" && typeof (target as { "@path"?: unknown })["@path"] === "string" ? (target as { "@path": string })["@path"] : undefined;
      if (path === undefined) return;
      // A row of a query is read, never written: an input in a row keeps what is typed at an absolute path.
      if (!path.startsWith("/") && scope.startsWith(`/${ROWS_SCOPE}/`)) return;
      write(absolutePath(path, scope), value, traced);
    };
    const getData = (target: unknown): unknown => {
      const path = typeof target === "string" ? target : target && typeof target === "object" && typeof (target as { "@path"?: unknown })["@path"] === "string" ? (target as { "@path": string })["@path"] : undefined;
      return path === undefined ? undefined : getPath(model, absolutePath(path, scope));
    };
    const children = (list: unknown): ReactNode[] => {
      const value = list as ChildList | undefined;
      if (Array.isArray(value)) return value.map((childId) => <Slot key={childId}>{node(childId, scope, next, model)}</Slot>);
      if (value && typeof value === "object" && typeof value.componentId === "string") {
        const base = absolutePath(value.path, scope);
        const items = getPath(model, base);
        if (!Array.isArray(items)) return [];
        // Templates are not added to the trail check per item; depth still bounds them.
        return items.map((_, index) => <Slot key={index}>{node(value.componentId, `${base === "/" ? "" : base}/${index}`, next, model)}</Slot>);
      }
      return [];
    };
    // A row of a query is laid into a copy of the model at a place of its own, and the child is drawn there: its
    // relative paths read the row, its absolute ones the surface. The surface's own data never holds the row.
    const rows = (childId: unknown, list: Record<string, unknown>[]): ReactNode[] =>
      list.map((row, index) => {
        const place = `/${ROWS_SCOPE}/${id}/${index}`;
        return <Slot key={index}>{node(childId, place, next, setPath(model, place, row))}</Slot>;
      });
    // Its own element, keyed by kind, so a renderer's hooks belong to this component and a swap starts fresh.
    const rendered = (
      <Rendered
          render={render}
          args={{
            props: resolve(rest, context) as Record<string, unknown>,
            idle: (at) => typeof at === "string" && holdsNothing(surface.components, at, model, scope),
            component,
            peer: (at) => (typeof at === "string" ? surface.components[at] : undefined),
            child: (childId) => node(childId, scope, next, model),
            children,
            rows,
            dispatch,
            setData,
            getData,
            reportControls: (state) => {
              if (recorder && traced) {
                // Recorded when it differs from what was last reported, with what changed.
                const key = `${scope}|${id}`;
                const before = lastControls.current.get(key);
                const now = JSON.stringify(plain(state));
                if (before !== now) {
                  lastControls.current.set(key, now);
                  recorder.record({ kind: "state", name: "controls", detail: { controls: state, changed: diffJson(before === undefined ? {} : JSON.parse(before), JSON.parse(now)) } }, traced);
                }
              }
              controlsReported.current?.(id, state);
            },
            // A note is kept short whatever sent it: it is context for a model, not a payload.
            reportContext: (given) => {
              const note = { kind: String(given.kind).slice(0, 60), summary: String(given.summary).slice(0, 400), ...(given.subject && typeof given.subject === "object" ? { subject: given.subject } : {}) };
              recorder?.record({ kind: "event", name: `note: ${note.kind}`, detail: { type: "note", ...note, kept: !!contextReported.current } }, traced);
              contextReported.current?.(id, note);
            },
          }}
        />
    );
    const label = `${component.component} "${id}"`;
    const guarded = (
      <ComponentBoundary
        key={recorder && traced ? undefined : `${id}:${component.component}`}
        label={label}
        component={component}
        onError={(error) => report({ code: "RENDER_FAILED", surfaceId: surface.surfaceId, path: `/${id}`, message: `${label} could not be drawn: ${error.message}` }, traced)}
      >
        {rendered}
      </ComponentBoundary>
    );
    const drawn =
      recorder && traced && traceKey !== undefined ? (
        <Drawn key={`${id}:${component.component}`} recorder={recorder} scope={traced} held={held.current} surfaceKey={traceKey} kind={component.component}>
          {guarded}
        </Drawn>
      ) : (
        guarded
      );
    // Room the agent or a person gave this component's box, whatever kind it is.
    const least = typeof component.minHeight === "number" && component.minHeight > 0 ? component.minHeight : undefined;
    const boxed = least ? (
      <div className="sf-surface-sized" style={{ minHeight: least }}>
        {drawn}
      </div>
    ) : (
      drawn
    );
    return (
      <Slot key={id}>
        {frame ? frame(component, boxed) : boxed}
      </Slot>
    );
  };

  const body = (
    <div ref={surfaceBox} className={["sf-surface", "sf-container", className].filter(Boolean).join(" ")} data-surface={surface.surfaceId}>
      <SurfaceRuns.Provider value={runs}>
        <RecordSlots.Provider value={laySlot}>
          <Advice.Provider value={advise}>
            <Inputs.Provider value={inputs}>{Object.hasOwn(surface.components, "root") ? node("root", "/", []) : null}</Inputs.Provider>
          </Advice.Provider>
        </RecordSlots.Provider>
      </SurfaceRuns.Provider>
    </div>
  );
  const themed = surface.theme && ThemeScope ? <ThemeScope request={surface.theme as ThemeRequest} paintDocument={documentGround} onNote={(note) => contextReported.current?.("root", note)}>
      {body}
    </ThemeScope> : body;
  const imaged = !resolveImage ? themed : <Images.Provider value={resolveImage}>{ImageScope ? <ImageScope resolve={resolveImage}>{themed}</ImageScope> : themed}</Images.Provider>;
  return <Authoring.Provider value={authoring === true}>{imaged}</Authoring.Provider>;
}

function Slot({ children }: { children: ReactNode }) {
  const depth = useContext(Depth);
  return <Depth.Provider value={depth + 1}>{children}</Depth.Provider>;
}

function Notice({ text }: { text: string }) {
  return (
    <p className="sf-surface-notice" role="note">
      {text}
    </p>
  );
}

export interface UseSurfaces {
  surfaces: Surfaces;
  /** Applies one or more messages. Invalid messages are reported, not applied. */
  apply(messages: SurfaceMessage | SurfaceMessage[]): void;
  reset(): void;
  problems: SurfaceProblem[];
}

/**
 * Holds the surfaces built up from a stream of A2UI messages. Each message
 * is validated against the catalog before it is applied.
 */
export function useSurfaces(catalog: Catalog, initial: SurfaceMessage[] = []): UseSurfaces {
  // Dev tools: with a recorder above, every message is recorded as it is applied.
  const recorder = useRecorder();
  const holder = useRef<string | undefined>(undefined);
  const reduce = useCallback(
    (state: { surfaces: Surfaces; problems: SurfaceProblem[] }, messages: SurfaceMessage[], note?: (message: SurfaceMessage, surfaceId: string, issues: ValidationIssue[], error?: { code: string; message: string }) => void) => {
      let { surfaces } = state;
      const problems = [...state.problems];
      for (const message of messages) {
        const body = Object.values(message).find((v) => v !== null && typeof v === "object") as { surfaceId?: string } | undefined;
        const surfaceId = body?.surfaceId ?? "";
        // A malformed envelope stops here; a malformed component is applied and reported where it is drawn.
        const issues = catalog.validateMessage(message);
        // A theme request that cannot be applied in full does not stop the surface: it is drawn with the rest of the request, and the agent is told.
        const fatal = issues.filter((issue) => !isComponentIssue(issue) && !isThemeIssue(issue));
        if (fatal.length > 0) {
          problems.push(...fatal.map((issue) => ({ code: "VALIDATION_FAILED" as const, surfaceId, path: issue.path, message: issue.message })));
          note?.(message, surfaceId, issues, { code: "VALIDATION_FAILED", message: `${fatal[0]!.path} ${fatal[0]!.message}` });
          continue;
        }
        try {
          surfaces = applyMessage(surfaces, message);
          note?.(message, surfaceId, issues);
        } catch (error) {
          const code = error instanceof SurfaceError ? error.code : "INVALID_MESSAGE";
          problems.push({ code, surfaceId, path: "/", message: error instanceof Error ? error.message : String(error) });
          note?.(message, surfaceId, issues, { code, message: error instanceof Error ? error.message : String(error) });
        }
      }
      return { surfaces, problems };
    },
    [catalog],
  );
  const noted = useCallback(
    (message: SurfaceMessage, surfaceId: string, issues: ValidationIssue[], error?: { code: string; message: string }) => {
      if (!recorder) return;
      const key = `${(holder.current ??= newHolder("s"))}:${surfaceId}`;
      const event = recordMessage(recorder, { format: "a2ui", key, raw: message, message: upgradeMessage(message), issues, applied: !error, ...(error ? { error } : {}) });
      if (error) recorder.record({ kind: "problem", name: error.code, status: "error", surfaceId: key, detail: { code: error.code, path: "/", message: error.message } }, { traceId: event.traceId, spanId: event.spanId });
    },
    [recorder],
  );
  const [state, setState] = useState(() => reduce({ surfaces: {}, problems: [] }, initial));
  // What has been applied so far, read when the next message arrives, so each message is reduced (and recorded) once.
  const held = useRef(state);
  const first = useRef(initial);
  useLayoutEffect(() => {
    // The messages it opened with were applied before anything could record them.
    if (!recorder || first.current.length === 0) return;
    reduce({ surfaces: {}, problems: [] }, first.current, noted);
    first.current = [];
  }, [recorder, reduce, noted]);
  const apply = useCallback(
    (messages: SurfaceMessage | SurfaceMessage[]) => {
      held.current = reduce(held.current, Array.isArray(messages) ? messages : [messages], noted);
      setState(held.current);
    },
    [reduce, noted],
  );
  const reset = useCallback(() => {
    if (recorder && holder.current) recorder.record({ kind: "state", name: "reset", detail: { prefix: `${holder.current}:` } });
    held.current = { surfaces: {}, problems: [] };
    setState(held.current);
  }, [recorder]);
  // The recorder learns which surface object is which, so what is recorded where one is drawn joins its messages.
  if (recorder) for (const [id, surface] of Object.entries(state.surfaces)) recorder.tag(surface, `${(holder.current ??= newHolder("s"))}:${id}`);
  return { surfaces: state.surfaces, apply, reset, problems: state.problems };
}
