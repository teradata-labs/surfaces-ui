// @vitest-environment jsdom
import { ThemeProvider } from "@surfaces-ui/components";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { A2UI_VERSION } from "@surfaces-ui/document";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import type { SurfaceAction } from "@surfaces-ui/document";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const label = (id: string, text: string) => ({ id, component: "Text", text });
const button = (id: string, text: string, action: unknown, requires?: string[]) => [
  { id, component: "Button", child: `${id}-label`, action, ...(requires ? { requires } : {}) },
  label(`${id}-label`, text),
];
const set = (path: string, value: unknown) => ({ functionCall: { "@call": "setValue", args: { path, value } } });
const go = (to: string) => ({ functionCall: { "@call": "navigate", args: { to } } });

/** A store visit in three steps, moved between by its own buttons: no agent, no host code. */
const wizard: PageDocument = {
  id: "visit",
  title: "Store visit",
  catalogId: analyticsCatalog.id,
  a2ui: A2UI_VERSION,
  data: { step: 1, visit: {} },
  components: [
    { id: "root", component: "Column", children: ["one", "two", "three"] },
    { id: "one", component: "Column", visibleWhen: { path: "/step", equals: 1 }, children: ["store", "next-1"] },
    { id: "store", component: "TextField", label: "Store", value: { "@path": "/visit/store" }, required: true },
    ...button("next-1", "Next", set("/step", 2), ["store"]),
    { id: "two", component: "Column", visibleWhen: { path: "/step", equals: 2 }, children: ["note", "back-2", "next-2"] },
    { id: "note", component: "TextField", label: "Note", value: { "@path": "/visit/note" } },
    ...button("back-2", "Back", set("/step", 1)),
    ...button("next-2", "Review", set("/step", 3)),
    { id: "three", component: "Column", visibleWhen: { path: "/step", equals: 3 }, children: ["summary", "copy", "send", "done"] },
    { id: "summary", component: "Text", text: { "@path": "/visit/store" } },
    // A value copied from one place to another: `value` is a binding.
    ...button("copy", "Use store as note", set("/visit/note", { "@path": "/visit/store" })),
    ...button("send", "Send", { event: { name: "submit", context: { store: { "@path": "/visit/store" }, note: { "@path": "/visit/note" } } } }),
    ...button("done", "Done", go("/visits")),
  ],
};

const draw = (page: PageDocument, onAction = vi.fn<(action: SurfaceAction) => void>(), onDataChange = vi.fn<(data: unknown) => void>()) => {
  render(
    <ThemeProvider storage={null}>
      <SurfaceView surface={pageSurface(page)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onDataChange={onDataChange} />
    </ThemeProvider>,
  );
  return { onAction, onDataChange };
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const shown = (name: string) => screen.queryByRole("textbox", { name: new RegExp(name) }) !== null;

describe("actions a surface runs by itself", () => {
  it("is a page the catalog accepts", () => {
    expect(validatePage(wizard, analyticsCatalog)).toEqual([]);
  });

  it("moves a form through its steps with setValue, sending nothing to the host until the person sends it", () => {
    const { onAction, onDataChange } = draw(wizard);
    expect(shown("Store")).toBe(true);

    // The Next button waits for the store, as `requires` says: nothing moves.
    press("Next");
    expect(shown("Store")).toBe(true);

    fireEvent.change(screen.getByRole("textbox", { name: /Store/ }), { target: { value: "Leeds" } });
    press("Next");
    expect(shown("Store")).toBe(false);
    expect(shown("Note")).toBe(true);

    press("Back");
    expect(shown("Store")).toBe(true);
    press("Next");
    press("Review");
    expect(screen.getByText("Leeds")).toBeTruthy();

    // Every step so far happened in the surface: the host heard no event, only the data changing.
    expect(onAction).not.toHaveBeenCalled();
    expect(onDataChange).toHaveBeenLastCalledWith({ step: 3, visit: { store: "Leeds" } });

    press("Use store as note");
    press("Send");
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "submit", sourceComponentId: "send", context: { store: "Leeds", note: "Leeds" } });
  });

  it("moves focus to the step it showed when the button that ran it goes away", () => {
    draw(wizard);
    fireEvent.change(screen.getByRole("textbox", { name: /Store/ }), { target: { value: "Leeds" } });
    screen.getByRole("button", { name: "Next" }).focus();
    press("Next");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Note/ }));
    // A button that stays where it is keeps focus.
    screen.getByRole("button", { name: "Review" }).focus();
    press("Review");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Use store as note" }));
    screen.getByRole("button", { name: "Use store as note" }).focus();
    press("Use store as note");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Use store as note" }));
  });

  it("asks the host for a route with navigate, and only for a path of this app", () => {
    const page = (to: string): PageDocument => ({ ...wizard, data: { step: 3, visit: {} }, components: wizard.components.map((c) => (c.id === "done" ? { ...c, action: go(to) } : c)) });
    const { onAction } = draw(page("/visits"));
    press("Done");
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "navigate", sourceComponentId: "done", context: { to: "/visits" } });
    cleanup();

    for (const outside of ["https://example.com", "//example.com/visits", "visits", "javascript:alert(1)"]) {
      const refused = draw(page(outside)).onAction;
      press("Done");
      expect(refused).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("lists both in the agent prompt as functions a control runs", async () => {
    const { catalogPrompt } = await import("@surfaces-ui/document");
    const prompt = catalogPrompt(analyticsCatalog);
    expect(prompt).toContain('`setValue`, args `{ path: string, value: any }` → void');
    expect(prompt).toContain('{"functionCall":{"@call":"navigate","args":{"to":"…","values":"…"}}}');
  });
});

describe("a trimmed prompt", () => {
  it("writes the common components in full, lists the rest, and gives the rest through componentDocs", async () => {
    const { catalogPrompt, componentDocs, COMPONENT_DOCS_LIMIT } = await import("@surfaces-ui/document");
    const { commonAnalyticsComponents } = await import("../analytics.js");
    const full = catalogPrompt(analyticsCatalog);
    const trimmed = catalogPrompt(analyticsCatalog, { components: commonAnalyticsComponents });
    expect(trimmed.length).toBeLessThan(full.length / 2);
    expect(trimmed).toContain("### Chart");
    expect(trimmed).not.toContain("### Explorer");
    expect(trimmed).toContain("## More components");
    expect(trimmed).toMatch(/- `Explorer`: \S/);
    expect(trimmed).toContain("the `component_docs` tool");
    // A prop line several components share is said once, and named where it applies.
    expect(trimmed).toContain("## Shared props");
    expect(trimmed).toMatch(/Also takes: .*`minHeight`.* \(shared props\)\./);
    expect(catalogPrompt(analyticsCatalog, { sharedProps: false })).not.toContain("## Shared props");
    expect(full.length).toBeLessThan(catalogPrompt(analyticsCatalog, { sharedProps: false }).length);
    // Functions and the rules stay whole: setValue is still there.
    expect(trimmed).toContain("`setValue`");
    expect(full).not.toContain("## More components");

    const explorer = componentDocs(analyticsCatalog, ["Explorer"]);
    expect(explorer).toMatch(/^### Explorer/);
    // What the tool returns stands alone: every prop written out, as the prompt writes it with no shared props.
    expect(catalogPrompt(analyticsCatalog, { sharedProps: false })).toContain(explorer);
    expect(componentDocs(analyticsCatalog, ["Nope"])).toContain("Not in the catalog: Nope.");
    const many = Object.keys(analyticsCatalog.components).slice(0, COMPONENT_DOCS_LIMIT + 2);
    expect(componentDocs(analyticsCatalog, many)).toContain("ask again for the other 2");
  });
});
