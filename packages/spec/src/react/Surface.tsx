import { ImageResolverProvider, PageColors, Select, TextField, ThemeProvider, useOptionalTheme } from "@surfaces-ui/components";
import type { Surface, SurfaceComponent } from "@surfaces-ui/document";
import { type ImageScopeProps, SurfaceView as RuntimeSurfaceView, type SurfaceViewProps, type ThemeScopeProps } from "@surfaces-ui/runtime";
import { applyThemeRequest, defaultTheme } from "@surfaces-ui/tokens";
import { useMemo } from "react";
import { HeadedCharts, headedCharts } from "./headed.js";

// The runtime that draws a surface is `@surfaces-ui/runtime`, which has no components of its own. Everything it exports
// is exported here too; `SurfaceView` below is the same one, given this library's theme and image providers.
export * from "@surfaces-ui/runtime";

/**
 * Draws a surface in the look its agent asked for, inside the surface only:
 * the page around it keeps its own theme. A request that cannot be honoured
 * is reported above the surface, and the readable parts still apply.
 */
export function SurfaceTheme({ request, children }: ThemeScopeProps) {
  const host = useOptionalTheme();
  const base = host?.theme ?? defaultTheme;
  const key = JSON.stringify(request);
  const themes = host?.themes;
  const result = useMemo(() => applyThemeRequest(request, base, { themes }), [key, base, themes]); // eslint-disable-line react-hooks/exhaustive-deps
  const mode = result.mode ?? host?.mode ?? "system";
  return (
    <ThemeProvider key={`${key}:${JSON.stringify(base)}:${mode}`} scope="scoped" storage={null} initialTheme={result.theme} initialMode={mode}>
      {result.problems.map((problem) => (
        <p key={problem} className="sf-surface-notice" role="note">
          {problem}
        </p>
      ))}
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

/** The prop a component writes its answer to, as a path: an input's or a choice's `value`, a list's `select`, chips' `selected`. */
const answerPath = (component: SurfaceComponent): string | undefined => {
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

/**
 * What stands in for a choice that depends on one made above it (`visibleWhen` on a path nothing holds yet): its own
 * field, disabled, saying which to choose first, so the step looks whole before the person has chosen. It is drawn only
 * for a component that takes an answer; any other component that waits stays out until its time.
 */
export function waitingField(waits: SurfaceComponent, surface: Surface) {
  // A section that waits (a column holding the choice) stands in as its first choice.
  const component = firstAnswer(waits, surface, 0);
  if (!component) return null;
  const path = (waits.visibleWhen as { path?: string }).path;
  const asked = Object.values(surface.components).find((other) => other !== component && path !== undefined && answerPath(other) === path);
  const name = typeof asked?.label === "string" ? asked.label.replace(/\s*\((?:required|optional)\)\s*$/i, "").trim() : "";
  // Sentence case: "Choose supplier first", but an acronym or a name keeps its capitals.
  const said = name && /^[A-Z][a-z]/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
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
        <RuntimeSurfaceView {...props} className={className} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} waiting={props.waiting ?? waitingField} />
      </HeadedCharts.Provider>
    </PageColors>
  );
}
