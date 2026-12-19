// The Surfaces side of the page benchmark: one document drawn the way mountPage draws it, with the catalog its
// catalogId names. The document is fetched as JSON with its rows (source "page").
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { pageDataSource } from "@surfaces-ui/data";
import { analyticsCatalog, pageSurface, siteCatalog } from "@surfaces-ui/spec";
import { SurfaceView, analyticsRenderers, siteRenderers } from "@surfaces-ui/spec/react";
import { createRoot } from "react-dom/client";

const name = new URLSearchParams(location.search).get("doc")!;
const page = await (await fetch(`/out/pages/${name}.json`)).json();
const site = page.catalogId.includes("site");
createRoot(document.getElementById("root")!).render(
  <ThemeProvider storage={null} initialMode="light">
    <DataSourceProvider dataSource={pageDataSource(page.data)}>
      <SurfaceView surface={pageSurface(page)} catalog={site ? siteCatalog : analyticsCatalog} renderers={site ? siteRenderers : analyticsRenderers} />
    </DataSourceProvider>
  </ThemeProvider>,
);
