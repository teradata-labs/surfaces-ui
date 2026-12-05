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
import { catalogDocs, catalogJson, catalogPrompt } from "@surfaces-ui/document";
import { ICON_SAMPLE, OTHER_WORDS, closestIcons } from "../icons.js";
import { fromJsonRender } from "@surfaces-ui/document";
import { toJsonRender, toMarkup } from "@surfaces-ui/document";
import { type PageEdit, editPage, pageSurface, validatePage } from "@surfaces-ui/document";
import { siteCatalog } from "../site.js";
import type { Catalog } from "@surfaces-ui/document";
import { type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { analyticsMarkup, analyticsRenderers, markupComponents, siteRenderers, type SurfaceProblem, SurfaceView } from "./index.js";

afterEach(cleanup);

const sample: string[] = Object.values(ICON_SAMPLE).flat();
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
    expect(problem({ name: "undo-2" })).toBe('/name There is no icon named "undo-2". Closest: undo.');
    expect(problem({ name: "unicorn" })).toBe('/name There is no icon named "unicorn". Some there are: actions: add, edit, remove, search; status: warning, success; content: person, file; data: database, table, measure, pivot.');
    for (const name of ["", "toString", "__proto__", { "@path": "/name" }, undefined]) expect(problem({ name }), String(name)).toContain("/name");
    expect(problem({ name: "undo", size: 18 })).toContain("/size");
    expect(problem({ name: "undo", color: "red" })).not.toBe("");
  });

  it("costs an agent under 600 characters however many icons there are, and a validator has every name", () => {
    for (const catalog of [analyticsCatalog, siteCatalog] as Catalog[]) {
      const prompt = catalogPrompt(catalog);
      const from = prompt.indexOf("### Icon\n");
      const section = prompt.slice(from, prompt.indexOf("\n### ", from) + 1);
      expect(section.length, section).toBeLessThan(600);
      for (const name of sample) expect(section).toContain(name);
      // What is listed is the sample and no more, so a new icon adds nothing.
      expect(section).toContain(`hyphenated: ${sample.join(" ")}. Try others`);
      const schema = catalogJson(catalog).components as Record<string, { properties: { name: { enum: string[] } } }>;
      expect(schema.Icon!.properties.name.enum).toEqual([...ICON_NAMES]);
    }
    expect(sample.length).toBeLessThanOrEqual(25);
    for (const name of sample) expect(ICON_NAMES, name).toContain(name);
  });

  it("keeps the full list where it is asked for: the component's own page", () => {
    const page = catalogDocs(analyticsCatalog).Icon;
    for (const name of ICON_NAMES) expect(page, name).toContain(`\`${name}\``);
  });

  it("finds the closest names by word, by what is meant and by other libraries' names, best first", () => {
    const first: Record<string, string> = {
      trash: "remove", bin: "remove", gear: "settings", gears: "settings", "undo-2": "undo", "trash-2": "remove", TrashIcon: "remove", "fa-trash": "remove",
      "delete-user": "remove-person", "user-plus": "add-person", "arrow-up": "move-up", "chart-bar": "bar-chart", "dollar-sign": "money", "git-branch": "branch",
      "upstream-lineage": "lineage-upstream", bell: "notifications", x_mark: "close", "refresh-cw": "refresh", "alert-triangle": "warning", database2: "database",
    };
    for (const [given, name] of Object.entries(first)) expect(closestIcons(given)[0], given).toBe(name);
    expect(closestIcons("sql join").slice(0, 4).sort()).toEqual(["anti-join", "full-join", "inner-join", "left-join"]);
    for (const given of ["chart", "join", "arrow", "a b c d e f g h i j", "x".repeat(5000)]) expect(closestIcons(given).length, given).toBeLessThanOrEqual(5);
    for (const given of ["unicorn", "", undefined, 3, {}, "__proto__", "constructor"]) expect(closestIcons(given), String(given)).toEqual([]);
    // Every name it can give exists, the other words' included.
    for (const entry of OTHER_WORDS.split(" ")) for (const name of entry.split(":")[1]!.split(",")) expect(ICON_NAMES, entry).toContain(name);
    for (const entry of OTHER_WORDS.split(" ")) expect(ICON_NAMES as readonly string[], entry).not.toContain(entry.split(":")[0]);
  });

  it("costs the surface one component: the rest is drawn, and the refusal is reported for the agent", async () => {
    const problems: SurfaceProblem[] = [];
    const surface = pageSurface({ id: "p", title: "P", catalogId: analyticsCatalog.id, components: [
      { id: "root", component: "Column", children: ["bad", "words", "good"] },
      { id: "bad", component: "Icon", name: "trash" },
      { id: "words", component: "Text", text: "Still here" },
      { id: "good", component: "Icon", name: "undo" },
    ] });
    const { container } = render(<DataSourceProvider dataSource={memoryDataSource({ tables: {} })}><SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onProblem={(p) => problems.push(p)} /></DataSourceProvider>);
    expect(container.textContent).toContain("Still here");
    await waitFor(() => expect(container.querySelector("svg[data-icon=undo]")).toBeTruthy());
    await waitFor(() => expect(problems.map((p) => `${p.path} ${p.message}`)).toEqual(['/bad/name There is no icon named "trash". Closest: remove, remove-person.']));
  });

  it("offers a stand-in for a wrong name and for nothing else, and the stand-in is valid in every catalog", () => {
    for (const catalog of [analyticsCatalog, basicsCatalog, siteCatalog] as Catalog[]) {
      const [labelled] = catalog.validateComponent(icon({ name: "trash", size: 20, label: "Delete", minHeight: 80 }));
      expect(labelled!.instead).toEqual({ id: "root", component: "Text", text: "Delete", minHeight: 80 });
      const [bare] = catalog.validateComponent(icon({ name: "trash" }));
      expect(bare!.instead).toEqual({ id: "root", component: "Text", text: "", visibleWhen: { path: "/@left-out", equals: true } });
      for (const one of [labelled!, bare!]) expect(catalog.validateComponent(one.instead)).toEqual([]);
      // As strict as ever: refused still, and no stand-in where anything else is wrong.
      for (const props of [{}, { name: 3 }, { name: { "@path": "/n" } }, { name: "trash", size: 18 }, { name: "trash", color: "red" }, { name: "undo", size: 18 }]) {
        const issues = catalog.validateComponent(icon(props));
        expect(issues.length, JSON.stringify(props)).toBeGreaterThan(0);
        expect(issues.every((one) => one.instead === undefined), JSON.stringify(props)).toBe(true);
      }
      expect(catalog.validateComponent({ id: "t", component: "Text" })[0]!.instead).toBeUndefined();
    }
  });

  it("draws a stand-in as its label, and with none takes no room", () => {
    const standIn = (props: Record<string, unknown>) => analyticsCatalog.validateComponent(icon(props))[0]!.instead as SurfaceComponent;
    expect(render(view(analyticsCatalog, analyticsRenderers, standIn({ name: "trash", label: "Delete" }))).container.textContent).toBe("Delete");
    cleanup();
    const { container } = render(view(analyticsCatalog, analyticsRenderers, standIn({ name: "trash" })));
    expect(container.querySelector(".sf-a2-text, [role=note]")).toBeNull();
  });

  it("rejects the edit, unless a host asks for the stand-in, which leaves no container naming what is missing", () => {
    const page = { id: "p", title: "P", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Column", children: ["i"] }] };
    const edits: PageEdit[] = [{ op: "set", component: { id: "i", component: "Icon", name: "trash" } }, { op: "set", component: { id: "t", component: "Text" } }];
    const strict = editPage(page, edits, analyticsCatalog);
    expect([strict.rejected.length, strict.leftOut.length, strict.page.components.length]).toEqual([2, 0, 1]);
    const eased = editPage(page, edits, analyticsCatalog, { leaveOut: true });
    expect(eased.rejected.map((r) => r.reason).join()).toContain("/text");
    expect(eased.leftOut.map((r) => r.reason)).toEqual(['/name There is no icon named "trash". Closest: remove, remove-person.']);
    expect(validatePage(eased.page, analyticsCatalog)).toEqual([]);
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
