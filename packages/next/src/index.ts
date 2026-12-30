export * from "./routes.js";
export * from "./params.js";
export * from "./prepare.js";
export * from "./metadata.js";
export * from "./SitePage.js";
export * from "./SurfaceSection.js";
export { assertPage } from "./check.js";
// The one that loads its script where it is drawn. `@surfaces-ui/next/client` has the component itself.
export { SiteSurface } from "./lazy.js";
export type { SiteSurfaceProps } from "./client.js";
