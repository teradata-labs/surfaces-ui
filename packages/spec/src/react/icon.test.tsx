// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { ICON_NAMES } from "@surfaces-ui/icons";
import { cleanup, render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { basicsCatalog } from "../basics.js";
import { catalogJson, catalogPrompt } from "../generate.js";
import { fromJsonRender } from "../jsonrender.js";
import { toJsonRender, toMarkup } from "../markup.js";
import { pageSurface } from "../page.js";
import { siteCatalog } from "../site.js";
import type { Catalog } from "../catalog.js";
import { type SurfaceComponent, applyMessages } from "../surface.js";
import { analyticsMarkup, analyticsRenderers, markupComponents, siteRenderers, SurfaceView } from "./index.js";

afterEach(cleanup);

const icon = (props: Record<string, unknown>) => ({ id: "root", component: "Icon", ...props }) as SurfaceComponent;
const view = (catalog: Catalog, renderers: typeof analyticsRenderers, component: SurfaceComponent) => (
  <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
    <SurfaceView surface={pageSurface({ id: "p", title: "P", catalogId: catalog.id, components: [component] })} catalog={catalog} renderers={renderers} />
  </DataSourceProvider>
);

describe("Icon in the catalog", () => {
  it("takes every name in the set, in every catalog, and the three ways of writing it are the same component", () => {
    for (const name of ICON_NAMES) {
      const component = icon({ name, size: 20, label: "A label" });
      for (const catalog of [analyticsCatalog, basicsCatalog, siteCatalog]) expect(catalog.validateComponent(component), name).toEqual([]);
      const read = applyMessages({}, fromJsonRender(toJsonRender([component]), analyticsCatalog)).main!;
      expect(Object.values(read.components), name).toEqual([component]);
      expect(markupComponents(createElement(analyticsMarkup.Icon!, { name, size: 20, label: "A label" })).components, name).toEqual([component]);
      expect(toMarkup([component]), name).toBe(`<Ui.Icon name="${name}" size={20} label="A label" />`);
    }
  });

  it("refuses an invented name, a size off the scale and anything else, and says how to correct it", () => {
    const problem = (props: Record<string, unknown>) => analyticsCatalog.validateComponent(icon(props)).map((p) => `${p.path} ${p.message}`).join();
    expect(problem({ name: "undo-2" })).toBe('/name There is no icon named "undo-2". Close to it: undo.');
    expect(problem({ name: "unicorn" })).toContain("Use a name listed for Icon.");
    for (const name of ["", "toString", "__proto__", { "@path": "/name" }, undefined]) expect(problem({ name }), String(name)).toContain("/name");
    expect(problem({ name: "undo", size: 18 })).toContain("/size");
    expect(problem({ name: "undo", color: "red" })).not.toBe("");
  });

  it("gives an agent each name once and a validator all of them", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    const section = prompt.slice(prompt.indexOf("### Icon"), prompt.indexOf("### Divider"));
    expect(section).toContain("`name`: icon name —");
    for (const name of ICON_NAMES) expect(section, name).toContain(name);
    expect(section.length).toBeLessThan(2900);
    const schema = catalogJson(analyticsCatalog).components as Record<string, { properties: { name: { enum: string[] } } }>;
    expect(schema.Icon!.properties.name.enum).toEqual([...ICON_NAMES]);
  });

  it("is decoration without a label, and read aloud with one", async () => {
    const { container, rerender } = render(view(analyticsCatalog, analyticsRenderers, icon({ name: "undo" })));
    await waitFor(() => expect(container.querySelectorAll("svg[data-icon=undo] path").length).toBeGreaterThan(0));
    expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    rerender(view(analyticsCatalog, analyticsRenderers, icon({ name: "left-join", size: 24, label: "Left join" })));
    const svg = container.querySelector("svg[data-icon=left-join]")!;
    expect([svg.getAttribute("role"), svg.getAttribute("aria-label"), svg.getAttribute("width"), svg.getAttribute("aria-hidden")]).toEqual(["img", "Left join", "24", null]);
  });

  it("is drawn by the site catalog too, and on a server as an empty one of the same size", () => {
    const html = renderToString(view(siteCatalog, siteRenderers, icon({ name: "undo", size: 24 })));
    expect(html).toMatch(/<svg width="24" height="24"[^>]*data-icon="undo"[^>]*><\/svg>/);
  });

  it("draws nothing for an invented name: the notice stands in its place", () => {
    const { container } = render(view(analyticsCatalog, analyticsRenderers, icon({ name: "undo-2" })));
    expect(container.querySelector("svg[data-icon]")).toBeNull();
    expect(container.querySelector("[role=note]")!.textContent).toContain("undo-2");
  });
});
