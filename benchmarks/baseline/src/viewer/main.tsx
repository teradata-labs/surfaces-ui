import { connectDataSource } from "@surfaces-ui/client-connect";
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import "./viewer.css";
import { type Surface, analyticsCatalog, appCatalog, formsCatalog, siteCatalog } from "@surfaces-ui/spec";
import { SurfaceView, analyticsRenderers, appRenderers, basicsRenderers, siteRenderers } from "@surfaces-ui/spec/react";
import { createRoot } from "react-dom/client";

/**
 * Draws one surface the way a developer would with the package alone: `SurfaceView`, the catalog's own renderers, a
 * `DataSourceProvider` over the data server. The surface is read from `?doc=<name>`; light mode, so every page is
 * checked and photographed the same way. The polish branch also gave `ThemeProvider` `fonts="cdn"` and `paintDocument`, and `SurfaceView`
 * `documentGround`; main has none of the three, so they are not passed (web fonts fall back to the system's, the document ground is the theme's default).
 */
const query = new URLSearchParams(window.location.search);
const kind = query.get("catalog");
const site = kind === "site";
// Each catalog with its own renderers, as a developer would pass them: a surface made under one is not drawn under another.
const [catalog, renderers] = site ? [siteCatalog, siteRenderers] : kind === "app" ? [appCatalog, appRenderers] : kind === "forms" ? [formsCatalog, basicsRenderers] : [analyticsCatalog, analyticsRenderers];
const data = connectDataSource({ baseUrl: query.get("server") ?? "http://127.0.0.1:5230" });
const response = await fetch(`/bench-doc/${encodeURIComponent(query.get("doc") ?? "")}.json`);
const surface = (await response.json()) as Surface;

// As the shipped page host does: a landing layout is not capped or padded (its bands reach the window's edges); any other page keeps its margin.
const root = window.document.getElementById("root")!;
// A page of bands (a top-level component with a tone other than default) is a landing layout unless the page sets a layout, as the host does.
type Node = { component?: string; children?: string[]; tone?: string };
const nodes = (surface as unknown as { components?: Record<string, Node> }).components ?? {};
const top = (nodes.root?.children ?? []).map((id) => nodes[id]).filter((c): c is Node => Boolean(c));
const bands = top.some((c) => c.tone && c.tone !== "default");
const theme = ((surface as { theme?: { layout?: string } }).theme ??= {});
if (bands && !theme.layout) theme.layout = "landing";
if (theme.layout === "landing") root.setAttribute("data-bleed", "");

createRoot(root).render(
  <ThemeProvider storage={null} initialMode="light">
    <DataSourceProvider dataSource={data}>
      <SurfaceView surface={surface} catalog={catalog} renderers={renderers} />
    </DataSourceProvider>
  </ThemeProvider>,
);
