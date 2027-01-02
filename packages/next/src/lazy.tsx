"use client";

import { Suspense, lazy } from "react";
import type { SiteSurfaceProps } from "./client.js";

const Loaded = lazy(() => import("./client.js").then((module) => ({ default: module.SiteSurface })));

/**
 * `SiteSurface`, with the script that draws the components fetched only where one is drawn. That script is a few
 * megabytes, and a bundler adds a client component to every route whose files import it, drawn or not: a page that
 * picks its parts from a map of components (an MDX page, say) would otherwise load it for every part it never
 * shows. The page is still rendered to HTML on the server, and stays as the server drew it while the script loads.
 */
export function SiteSurface(props: SiteSurfaceProps) {
  return (
    <Suspense fallback={null}>
      <Loaded {...props} />
    </Suspense>
  );
}
