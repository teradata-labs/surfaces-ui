import { ImageResolverProvider, PageColors, ThemeProvider, useOptionalTheme } from "@surfaces-ui/components";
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

/**
 * `SurfaceView` from `@surfaces-ui/runtime`, with this library's components behind its slots: a surface that asks for
 * a theme is drawn in it (`ThemeProvider`, scoped to the surface), and `resolveImage` reaches `Image` and `Markdown`
 * (`ImageResolverProvider`). A host that passes `themeScope` or `imageScope` of its own still wins.
 */
export function SurfaceView(props: SurfaceViewProps) {
  const headed = useMemo(() => headedCharts(props.surface), [props.surface]);
  return (
    <PageColors>
      <HeadedCharts.Provider value={headed}>
        <RuntimeSurfaceView {...props} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />
      </HeadedCharts.Provider>
    </PageColors>
  );
}
