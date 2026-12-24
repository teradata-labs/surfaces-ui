import { ImageResolverProvider, PageColors, Select, TextField, ThemeProvider, label as labelOf, useOptionalTheme } from "@surfaces-ui/components";
import type { Surface, SurfaceComponent } from "@surfaces-ui/document";
import { type ImageScopeProps, SurfaceView as RuntimeSurfaceView, type SurfaceViewProps, type ThemeScopeProps } from "@surfaces-ui/runtime";
import { applyThemeRequest, defaultTheme } from "@surfaces-ui/tokens";
import { createContext, useEffect, useMemo } from "react";
import { HeadedCharts, headedCharts } from "./headed.js";

// The runtime that draws a surface is `@surfaces-ui/runtime`, which has no components of its own. Everything it exports
// is exported here too; `SurfaceView` below is the same one, given this library's theme and image providers.
export * from "@surfaces-ui/runtime";

/**
 * Draws a surface in the look its agent asked for, inside the surface only:
 * the page around it keeps its own theme. What cannot be honoured is left out and
 * the rest still applies; the reader is told nothing (the page draws), and the
 * agent is told what was left out, through `onNote`.
 */
export function SurfaceTheme({ request, onNote, paintDocument, children }: ThemeScopeProps) {
  const host = useOptionalTheme();
  const base = host?.theme ?? defaultTheme;
  const key = JSON.stringify(request);
  const themes = host?.themes;
  const result = useMemo(() => applyThemeRequest(request, base, { themes }), [key, base, themes]); // eslint-disable-line react-hooks/exhaustive-deps
  const mode = result.mode ?? host?.mode ?? "system";
  const said = result.problems.join(" ");
  useEffect(() => {
    if (said) onNote?.({ kind: "advice.theme", summary: `Part of this page's theme was left out, and the rest is drawn: ${said}`, subject: { problems: result.problems } });
  }, [said]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ThemeProvider key={`${key}:${JSON.stringify(base)}:${mode}`} scope="scoped" storage={null} initialTheme={result.theme} initialMode={mode} paintDocument={paintDocument}>
      {children}
    </ThemeProvider>
  );
}

/** Gives a surface's `resolveImage` to this library's `Image` and `Markdown`. */
export function SurfaceImages({ resolve, children }: ImageScopeProps) {
  return <ImageResolverProvider resolve={resolve}>{children}</ImageResolverProvider>;
}

const TYPED = new Set(["TextField", "NumberField", "DateTimeInput"]);
const ANSWERS = new Set(["TextField", "NumberField", "ChoicePicker", "DateTimeInput", "CheckBox", "Slider"]);

/** Components whose `value` (or other bound prop) is something they show, not an answer a person gives. */
const SHOWS = new Set(["Stat", "Text", "Metric", "Badge", "Progress", "KeyValue", "Link", "Image", "Sparkline"]);
/** What a waiting list of facts is called when it has no label of its own. */
const FACTS = new Set(["RowList", "KeyValue", "Stat"]);

/** The prop a component writes its answer to, as a path: an input's or a choice's `value`, a list's `select`, chips' `selected`. */
const answerPath = (component: SurfaceComponent): string | undefined => {
  if (SHOWS.has(component.component)) return undefined;
  for (const key of ["value", "select", "selected"]) {
    const at = (component as Record<string, unknown>)[key];
    if (at !== null && typeof at === "object" && typeof (at as { "@path"?: unknown })["@path"] === "string") return (at as { "@path": string })["@path"];
  }
  return undefined;
};
const firstAnswer = (component: SurfaceComponent, surface: Surface, depth: number): SurfaceComponent | undefined => {
  if (answerPath(component) !== undefined) return component;
  const held = (component as Record<string, unknown>).children;
  const ids = [(component as Record<string, unknown>).child, ...(Array.isArray(held) ? held : [])];
  for (const id of ids) {
    const inner = typeof id === "string" && depth < 4 && Object.hasOwn(surface.components, id) ? firstAnswer(surface.components[id]!, surface, depth + 1) : undefined;
    if (inner) return inner;
  }
  return undefined;
};
const words = (id: string) => id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The surface being drawn, for a line that says which choice a component is waiting on. */
export const WaitingOn = createContext<Surface | undefined>(undefined);

/**
 * What the control that writes `path` is called, for "Choose region first": its label without "(required)", in sentence
 * case (an acronym or a name keeps its capitals); empty when nothing that has a label writes there.
 */
export function choiceName(surface: Surface, path: string | undefined, except?: SurfaceComponent): string {
  const asked = Object.values(surface.components).find((other) => other !== except && path !== undefined && answerPath(other) === path);
  const name = typeof asked?.label === "string" ? asked.label.replace(/\s*\((?:required|optional)\)\s*$/i, "").trim() : "";
  return name && /^[A-Z][a-z]/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
}

/**
 * What stands in for a choice that depends on one made above it (`visibleWhen` on a path nothing holds yet): its own
 * field, disabled, saying which to choose first, so the step looks whole before the person has chosen. It is drawn only
 * for a component that takes an answer; any other component that waits stays out until its time.
 */
export function waitingField(waits: SurfaceComponent, surface: Surface) {
  // A section that waits (a column holding the choice) stands in as its first choice.
  const component = firstAnswer(waits, surface, 0);
  if (!component && !FACTS.has(waits.component)) return null;
  const said = choiceName(surface, (waits.visibleWhen as { path?: string }).path, component);
  if (!component) {
    // Facts that follow from the choice (a supplier's risk tier) are not a control to fill in: their label over a quiet line.
    const title = typeof waits.label === "string" ? waits.label : "";
    // Say what will appear, from the labels of the facts it holds: "Risk tier and average lead time appear once you choose a supplier".
    const raw: string[] = [];
    const walk = (c: SurfaceComponent, depth: number) => {
      if (c !== waits && FACTS.has(c.component)) for (const l of Array.isArray(c.items) ? (c.items as { label?: unknown }[]).map((i) => i.label) : [c.label]) if (typeof l === "string" && l) raw.push(l);
      if (depth < 4) for (const id of [c.child, ...((c.children as unknown[] | undefined) ?? [])]) if (typeof id === "string" && surface.components[id]) walk(surface.components[id]!, depth + 1);
    };
    walk(waits, 0);
    const names = raw.map((l, i) => (i && /^[A-Z][a-z]/.test(l) ? l[0]!.toLowerCase() + l.slice(1) : l));
    const line = said ? (names.length ? labelOf("form.factsShow", { names: new Intl.ListFormat("en").format(names), name: `the ${said}` }) : labelOf("surface.chooseFirst", { name: said })) : labelOf("form.factWaiting");
    return (
      <div className="sf-a2-waiting sf-form-field sf-form-fact" data-waiting-fact={waits.id}>
        {title && <span className="sf-form-label">{title}</span>}
        {/* The lines the facts will fill, each with a dash for its value: the panel is already the size and shape it will be and says what is coming; a screen reader is told in words. */}
        {raw.length > 0 && (
          <dl className="sf-a2-keyvalue sf-form-fact-rows" aria-hidden="true">
            {raw.map((label) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{"\u2014"}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className={raw.length > 0 ? "sf-visually-hidden" : "sf-form-fact-value"} data-waiting="">
          {line}
        </p>
      </div>
    );
  }
  const label = typeof component.label === "string" && component.label ? component.label : words(component.id);
  const hint = said ? `Choose ${said} first` : "Choose the option above first";
  return (
    <div className="sf-a2-waiting" data-waiting={component.id}>
      {TYPED.has(component.component) ? <TextField label={label} value="" onChange={() => {}} disabled placeholder={hint} /> : <Select label={label} value="" onChange={() => {}} disabled options={[]} placeholder={hint} />}
    </div>
  );
}

/**
 * `SurfaceView` from `@surfaces-ui/runtime`, with this library's components behind its slots: a surface that asks for
 * a theme is drawn in it (`ThemeProvider`, scoped to the surface), and `resolveImage` reaches `Image` and `Markdown`
 * (`ImageResolverProvider`). A host that passes `themeScope` or `imageScope` of its own still wins.
 */
export function SurfaceView(props: SurfaceViewProps) {
  const headed = useMemo(() => headedCharts(props.surface), [props.surface]);
  // A surface that asks for several answers is a form, and reads best at the width of one: `sf-form-surface` gives it
  // a measure and centres it. A page with one box among its charts is not changed.
  const answers = Object.values(props.surface.components ?? {}).filter((component) => ANSWERS.has(component.component)).length;
  const className = answers > 1 ? [props.className, "sf-form-surface"].filter(Boolean).join(" ") : props.className;
  return (
    <PageColors>
      <HeadedCharts.Provider value={headed}>
        <WaitingOn.Provider value={props.surface}>
        <RuntimeSurfaceView {...props} className={className} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} waiting={props.waiting ?? waitingField} />
        </WaitingOn.Provider>
      </HeadedCharts.Provider>
    </PageColors>
  );
}
