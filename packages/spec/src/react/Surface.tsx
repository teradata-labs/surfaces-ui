import { ImageResolverProvider, ThemeProvider, useOptionalTheme } from "@surfaces-ui/components";
import { type ImageScopeProps, SurfaceView as RuntimeSurfaceView, type SurfaceViewProps, type ThemeScopeProps } from "@surfaces-ui/runtime";
import { applyThemeRequest, defaultTheme } from "@surfaces-ui/tokens";
import { useMemo } from "react";

// The runtime that draws a surface is `@surfaces-ui/runtime`, which has no components of its own. What of it is
// exported here too is listed by name in `fromRuntime.ts`; `SurfaceView` below is the runtime's, given this library's
// theme and image providers, and is exported in place of it.
export * from "./fromRuntime.js";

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
    <ThemeProvider key={`${JSON.stringify(result.theme)}:${mode}`} scope="scoped" storage={null} initialTheme={result.theme} initialMode={mode}>
      <ThemeNotes problems={result.problems} adjusted={result.adjusted} adjustedModes={result.adjustedModes} />
      {children}
    </ThemeProvider>
  );
}

/**
 * What a theme request could not do, above the surface. An accent moved only for the mode that is not being drawn
 * is left unsaid: nothing the reader sees was changed, and a page in light said its dark accent had been moved.
 */
function ThemeNotes({ problems, adjusted, adjustedModes }: { problems: string[]; adjusted?: string[]; adjustedModes?: ("light" | "dark")[] }) {
  const drawn = useOptionalTheme()?.resolvedMode;
  const unseen = drawn !== undefined && adjustedModes !== undefined && !adjustedModes.includes(drawn);
  return (
    <>
      {problems
        .filter((problem) => !(unseen && adjusted?.includes(problem)))
        .map((problem) => (
          <p key={problem} className="sf-surface-notice" role="note">
            {problem}
          </p>
        ))}
    </>
  );
}

/** Gives a surface's `resolveImage` to this library's `Image` and `Markdown`. */
export function SurfaceImages({ resolve, children }: ImageScopeProps) {
  return <ImageResolverProvider resolve={resolve}>{children}</ImageResolverProvider>;
}

/**
 * `SurfaceView` from `@surfaces-ui/runtime`, with this library's components behind its slots: a surface that asks for
 * a theme is drawn in it (`ThemeProvider`, scoped to the surface), and `resolveImage` reaches `Image` and `Markdown`
 * (`ImageResolverProvider`). A host that passes `themeScope` or `imageScope` of its own still wins.
 */
export function SurfaceView(props: SurfaceViewProps) {
  return <RuntimeSurfaceView {...props} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />;
}
