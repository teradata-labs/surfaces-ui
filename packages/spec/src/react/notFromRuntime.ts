const OURS = "this entry point has a view of the same name, which is the runtime's with this library's components behind its slots";

/**
 * The exports of `@surfaces-ui/runtime` that `@surfaces-ui/spec/react` does not pass on, each with why. Everything
 * else `runtime` exports is listed in `fromRuntime.ts`; `../passedOn.test.ts` holds the two lists to every export of
 * `runtime`. This file is not part of the package's API: no index exports it.
 */
export const NOT_FROM_RUNTIME: Readonly<Record<string, string>> = {
  AppView: OURS,
  CanvasView: OURS,
  DeckView: OURS,
  ReportView: OURS,
  SurfaceView: OURS,
};
