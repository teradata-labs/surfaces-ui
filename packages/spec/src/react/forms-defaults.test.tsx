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

  it("a button that waits is not aria-disabled, so it reads and is drawn as the button it is, and a press says what is missing", () => {
    draw(form);
    const go = screen.getByRole("button", { name: "Go" });
    expect(go.hasAttribute("aria-disabled")).toBe(false);
    expect((go as HTMLButtonElement).disabled).toBe(false);
    expect(go.getAttribute("data-waiting")).toBe("true");
    expect(go.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(/^Still needed:/)).toBeTruthy();
    fireEvent.click(go);
    expect(screen.getByRole("status").textContent).toContain("Nothing was sent");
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

describe("facts, marks and quiet lines in a form", () => {
  const statCard = [
    { id: "root", component: "Column", children: ["maker", "facts", "name", "email", "go", "go-label"] },
    { id: "maker", component: "FilterSelect", label: "Maker", column: "name", sourceId: "memory", sql: "SELECT * FROM makers", value: { "@path": "/maker" }, required: true },
    { id: "facts", component: "RowList", label: "Maker details", sourceId: "memory", sql: "SELECT * FROM makers", child: "tier", visibleWhen: { path: "/maker", empty: false } },
    { id: "tier", component: "Stat", label: "Risk tier", value: { "@path": "name" } },
    { id: "name", component: "TextField", label: "Full name", value: { "@path": "/n" }, required: true },
    { id: "email", component: "TextField", label: "Email", value: { "@path": "/e" } },
    { id: "go", component: "Button", child: "go-label", requires: ["maker", "name", "email"], action: { event: { name: "go" } } },
    text("go-label", "Go"),
  ] as SurfaceComponent[];

  it("stands in for facts that wait on a choice with a quiet line, never a disabled control", () => {
    draw(statCard);
    expect(document.querySelector("[data-waiting-fact]")).not.toBeNull();
    expect(screen.getByText("Risk tier will show once you choose the maker")).toBeTruthy();
    expect(screen.queryByLabelText("Risk tier")).toBeNull();
    expect(document.querySelector("[data-waiting] select")).toBeNull();
  });

  it("lists the lines the facts will fill, each with a dash, and says in words what is awaited for a screen reader only", () => {
    draw(statCard);
    const panel = document.querySelector("[data-waiting-fact]")!;
    expect([...panel.querySelectorAll("dt")].map((n) => n.textContent)).toEqual(["Risk tier"]);
    expect([...panel.querySelectorAll("dd")].map((n) => n.textContent)).toEqual(["\u2014"]);
    expect(panel.querySelector("dl")!.getAttribute("aria-hidden")).toBe("true");
    expect(panel.querySelector(".sf-visually-hidden")!.textContent).toBe("Risk tier will show once you choose the maker");
    expect(panel.querySelector(".sf-form-fact-value")).toBeNull();
  });

  it("marks every input a waiting Button needs, the choice included, and one the Button names although it did not say so", () => {
    draw(statCard);
    expect(screen.getByLabelText(/^Maker/).closest("label, .sf-fieldbox")?.textContent).toContain("(required)");
    expect(screen.getByLabelText(/^Full name/).closest("label, .sf-form-field")?.textContent).toContain("(required)");
    // Email is named by the Button, so it is required and marked, though the page said nothing.
    expect(screen.getByText("Email").closest("label")?.textContent).toContain("(required)");
  });

  it("marks each required field and adds no blanket line of its own", async () => {
    draw(statCard);
    await waitFor(() => expect(screen.getByText("Full name")).toBeTruthy());
    expect(document.querySelector("[data-all-required]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/all fields are required/i);
    for (const name of ["Maker", "Full name", "Email"]) expect(screen.getByText(name).closest("label, .sf-fieldbox")?.textContent).toContain("(required)");
  });

  it("keeps a sentence the page's author wrote as their text, and still marks every field", async () => {
    const withText = (words: string) => statCard.map((c) => (c.id === "root" ? { ...c, children: ["lead", ...(c.children as string[])] } : c)).concat([{ id: "lead", component: "Text", text: words } as SurfaceComponent]);
    draw(withText("All fields are required."));
    await waitFor(() => expect(screen.getByText("All fields are required.")).toBeTruthy());
    expect(document.querySelectorAll(".sf-form-required, .sf-fieldbox-required").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("Full name").closest("label")?.textContent).toContain("(required)");
  });

  it("shows a field's label once when the heading just above says the same", async () => {
    draw([{ id: "root", component: "Column", children: ["head", "part"] }, text("head", "Part to expedite", { variant: "h4" }), { id: "part", component: "TextField", label: "Part", value: { "@path": "/p" } }] as SurfaceComponent[]);
    await waitFor(() => expect(document.querySelector("[data-heading-shared]")).not.toBeNull());
    expect(screen.getByLabelText("Part")).toBeTruthy();
  });

  it("marks only the required inputs when another is optional", async () => {
    draw([...statCard.filter((c) => c.id !== "go"), { id: "other", component: "TextField", label: "Other", value: { "@path": "/o" } }, { id: "go", component: "Button", child: "go-label", requires: ["maker", "name"], action: { event: { name: "go" } } }].map((c) => (c.id === "root" ? { ...c, children: ["maker", "name", "other", "go", "go-label"] } : c)) as SurfaceComponent[]);
    await waitFor(() => expect(screen.getByText("Other")).toBeTruthy());
    expect(screen.getByText("Other").closest("label")?.textContent).not.toContain("(required)");
    expect(screen.getByText("Full name").closest("label")?.textContent).toContain("(required)");
  });

  it("draws a readOnly field as its label over its value, with a quiet line while it is empty", () => {
    draw([{ id: "root", component: "Column", children: ["tier", "lead"] }, { id: "tier", component: "TextField", label: "Risk tier", readOnly: true, value: { "@path": "/tier" } }, { id: "lead", component: "TextField", label: "Lead time", readOnly: true, placeholder: "Shown once a supplier is chosen", value: { "@path": "/lead" } }] as SurfaceComponent[], { tier: "B" });
    expect(screen.getByRole("group", { name: "Risk tier" }).textContent).toContain("B");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Shown once a supplier is chosen")).toBeTruthy();
  });
});
