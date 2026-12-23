// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { makers: [{ name: "Acme" }, { name: "Birch" }], items: [{ sku: "A-1", maker: "Acme" }, { sku: "B-1", maker: "Birch" }] } });
const draw = (components: SurfaceComponent[], data: unknown = {}) => {
  const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown> } }]).main!;
  return render(
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </DataSourceProvider>
    </ThemeProvider>,
  );
};
const text = (id: string, value: string, extra: object = {}) => ({ id, component: "Text", text: value, ...extra }) as SurfaceComponent;
const maker = { id: "maker", component: "FilterSelect", label: "Maker (required)", column: "name", sourceId: "memory", sql: "SELECT * FROM makers", value: { "@path": "/maker" }, required: true } as SurfaceComponent;
const items = { id: "items", component: "RowList", label: "Items", sourceId: "memory", sql: "SELECT * FROM items", child: "item", rowKey: "sku", select: { "@path": "/item" }, filters: [{ column: "maker", op: "eq", values: [{ "@path": "/maker" }] }], visibleWhen: { path: "/maker", empty: false } } as SurfaceComponent;

describe("a choice that depends on one not yet made", () => {
  const form = [{ id: "root", component: "Column", children: ["maker", "items"] }, maker, items, text("item", "x")];

  it("is shown disabled, naming what to choose first, and is replaced by the choice itself once the parent is chosen", async () => {
    draw(form);
    const stand = screen.getByLabelText("Items") as HTMLSelectElement;
    expect(stand.disabled).toBe(true);
    expect(stand.selectedOptions[0]?.textContent).toBe("Choose maker first");
    const pick = (await screen.findByLabelText("Maker (required)")) as HTMLSelectElement;
    await waitFor(() => expect(pick.options.length).toBeGreaterThan(2));
    fireEvent.change(pick, { target: { value: "Acme" } });
    await waitFor(() => expect(document.querySelectorAll(".sf-rowlist-press")).toHaveLength(1));
    expect(screen.queryByText("Choose maker first")).toBeNull();
    expect(document.querySelector("[data-waiting]")).toBeNull();
  });

  it("stands in for a section that holds the choice, and for a text box", () => {
    draw(
      [
        { id: "root", component: "Column", children: ["maker", "section", "note"] },
        maker,
        { id: "section", component: "Column", children: ["items"], visibleWhen: { path: "/maker", empty: false } },
        { ...items, visibleWhen: undefined },
        { id: "note", component: "TextField", label: "Note", value: { "@path": "/note" }, visibleWhen: { path: "/maker" } },
        text("item", "x"),
      ] as SurfaceComponent[],
    );
    expect((screen.getByLabelText("Items") as HTMLSelectElement).disabled).toBe(true);
    const note = screen.getByLabelText("Note") as HTMLInputElement;
    expect(note.disabled).toBe(true);
    expect(note.placeholder).toBe("Choose maker first");
  });

  it("leaves out what is not a choice, and what waits for one particular answer", () => {
    draw([
      { id: "root", component: "Column", children: ["maker", "words", "only"] },
      maker,
      text("words", "Parts of the maker", { visibleWhen: { path: "/maker", empty: false } }),
      { id: "only", component: "TextField", label: "Only for Acme", value: { "@path": "/only" }, visibleWhen: { path: "/maker", equals: "Acme" } },
    ] as SurfaceComponent[]);
    expect(screen.queryByText("Parts of the maker")).toBeNull();
    expect(screen.queryByLabelText("Only for Acme")).toBeNull();
    expect(document.querySelector("[data-waiting]")).toBeNull();
  });
});

describe("a Button that waits for inputs", () => {
  const form = [
    { id: "root", component: "Column", children: ["a", "b", "go"] },
    { id: "a", component: "TextField", label: "Full name", required: true, value: { "@path": "/a" } },
    { id: "b", component: "TextField", label: "Email", required: true, value: { "@path": "/b" } },
    { id: "go", component: "Button", variant: "primary", child: "go-label", requires: ["a", "b"], action: { event: { name: "go" } } },
    text("go-label", "Go"),
  ] as SurfaceComponent[];

  it("says under itself what is still needed, ties it to the button, and stops saying it when nothing is", () => {
    draw(form);
    const go = screen.getByRole("button", { name: "Go" });
    const said = screen.getByText("Still needed: Full name · Email");
    expect(go.getAttribute("aria-describedby")).toBe(said.id);
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Ada" } });
    expect(screen.getByText("Still needed: Email")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "a@b.co" } });
    expect(screen.queryByText(/Still needed/)).toBeNull();
    expect(go.hasAttribute("aria-disabled")).toBe(false);
    expect(go.hasAttribute("aria-describedby")).toBe(false);
  });

  it("keeps the same button element while it fills in, so a person's focus stays", () => {
    draw(form);
    const go = screen.getByRole("button", { name: "Go" });
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "a@b.co" } });
    expect(screen.getByRole("button", { name: "Go" })).toBe(go);
  });

  it("a button that names nothing is drawn as it was, with no box", () => {
    draw([{ id: "root", component: "Column", children: ["go"] }, { id: "go", component: "Button", child: "go-label", action: { event: { name: "go" } } }, text("go-label", "Go")] as SurfaceComponent[]);
    expect(document.querySelector(".sf-a2-button-wrap")).toBeNull();
  });
});

describe("a surface that is a form", () => {
  const field = (id: string) => ({ id, component: "TextField", label: id, value: { "@path": `/${id}` } }) as SurfaceComponent;

  it("takes a measure of its own when it asks for several answers, and not for one among other things", () => {
    draw([{ id: "root", component: "Column", children: ["one", "two"] }, field("one"), field("two")]);
    expect(document.querySelector(".sf-surface")!.classList.contains("sf-form-surface")).toBe(true);
    cleanup();
    draw([{ id: "root", component: "Column", children: ["one", "t"] }, field("one"), text("t", "A heading")]);
    expect(document.querySelector(".sf-surface")!.classList.contains("sf-form-surface")).toBe(false);
  });
});
