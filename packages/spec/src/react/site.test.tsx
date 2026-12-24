// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { removeComponentMessages, surfaceOutline } from "../arrange.js";
import { basicsCatalog } from "../basics.js";
import { A2UI_VERSION } from "@surfaces-ui/document";
import { SITE_COMPONENT_NAMES, siteCatalog } from "../site.js";
import { type SurfaceAction, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { SurfaceView } from "./Surface.js";
import { MediaPolicyProvider, mediaAddress, siteLink, siteRenderers } from "./site.js";

afterEach(cleanup);

const surfaceOf = (components: SurfaceComponent[]) =>
  applyMessages({}, [
    { version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: siteCatalog.id } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "main", components } },
  ]).main!;

function draw(components: SurfaceComponent[], wrap: (node: ReactNode) => ReactNode = (node) => node) {
  const onAction = vi.fn<(a: SurfaceAction) => void>();
  const onProblem = vi.fn();
  const onControlsChange = vi.fn();
  const view = render(
    <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
      {wrap(<SurfaceView surface={surfaceOf(components)} catalog={siteCatalog} renderers={siteRenderers} onAction={onAction} onProblem={onProblem} onControlsChange={onControlsChange} />)}
    </DataSourceProvider>,
  );
  return { ...view, onAction, onProblem, onControlsChange };
}

/** An example as a whole surface: the component as root, and a Text for each child it names. */
function exampleSurface(name: string): SurfaceComponent[] {
  const example = siteCatalog.components[name]!.example as SurfaceComponent;
  const named = [
    ...(Array.isArray(example.children) ? (example.children as string[]) : []),
    ...(typeof example.child === "string" ? [example.child] : []),
    ...(typeof example.aside === "string" ? [example.aside] : []),
    ...(Array.isArray(example.examples) ? (example.examples as { child: string }[]).map((e) => e.child) : []),
  ];
  return [{ ...example, id: "root" }, ...named.map((id) => ({ id, component: "Text", text: `Child ${id}` }))];
}

describe("the site catalog", () => {
  it("draws a path on the site as a link opened in place, and an address elsewhere in a new tab", () => {
    draw([
      { id: "root", component: "Column", children: ["here", "there", "bad"] },
      { id: "here", component: "Link", text: "Pricing", url: "/pricing" },
      { id: "there", component: "Link", text: "Source", url: "https://example.com" },
      { id: "bad", component: "Link", text: "Elsewhere", url: "//example.com" },
    ]);
    expect(screen.getByRole("link", { name: "Pricing" }).getAttribute("href")).toBe("/pricing");
    expect(screen.getByRole("link", { name: "Pricing" }).hasAttribute("target")).toBe(false);
    expect(screen.getByRole("link", { name: "Source" }).getAttribute("target")).toBe("_blank");
    expect(screen.queryByRole("link", { name: "Elsewhere" })).toBeNull();
  });

  it("is the basics and the site's own components, each with a valid example", () => {
    expect(siteCatalog.names).toEqual([...basicsCatalog.names, ...SITE_COMPONENT_NAMES]);
    for (const name of siteCatalog.names) expect(siteCatalog.validateComponent(siteCatalog.components[name]!.example), name).toEqual([]);
    expect(Object.keys(siteRenderers).sort()).toEqual([...siteCatalog.names].sort());
  });

  it("keeps the two catalogs apart: no data components for a site, no site components for data", () => {
    expect(siteCatalog.validateComponent({ id: "m", component: "Metric", sourceId: "s", sql: "SELECT 1", label: "Rows" })[0]!.message).toMatch(/Unknown component/);
    expect(analyticsCatalog.validateComponent(siteCatalog.components.Hero!.example)[0]!.message).toMatch(/Unknown component/);
  });

  it("draws every example with no problems", () => {
    for (const name of SITE_COMPONENT_NAMES) {
      const { onProblem, unmount } = draw(exampleSurface(name));
      expect(onProblem, name).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("finds the children a hero, a frame and a showcase hold, and can take a showcase example off", () => {
    const surface = surfaceOf([
      { id: "root", component: "Column", children: ["hero", "show"] },
      { id: "hero", component: "Hero", title: "Hi", children: ["go"] },
      { id: "go", component: "Button", child: "go-label", action: { event: { name: "go" } } },
      { id: "go-label", component: "Text", text: "Go" },
      { id: "show", component: "Showcase", label: "Pick", examples: [{ id: "a", name: "A", child: "a-view" }, { id: "b", name: "B", child: "b-view" }] },
      { id: "a-view", component: "Text", text: "A" },
      { id: "b-view", component: "Text", text: "B" },
    ]);
    expect(surfaceOutline(surface).map((item) => item.id)).toEqual(["root", "hero", "go", "go-label", "show", "a-view", "b-view"]);
    const removed = removeComponentMessages(surface, "a-view");
    const sent = "messages" in removed ? (removed.messages[0] as { updateComponents: { components: { examples?: unknown[] }[] } }) : undefined;
    expect(sent?.updateComponents.components[0]!.examples).toHaveLength(1);
  });
});

describe("site renderers", () => {
  it("send the id of a card, a nav item, a footer link or a post that is not a link", () => {
    const { onAction } = draw([
      { id: "root", component: "Column", children: ["cards", "posts"] },
      { id: "cards", component: "FeatureGrid", items: [{ id: "analyst", title: "Analyst" }], action: { event: { name: "select" } } },
      { id: "posts", component: "PostList", posts: [{ id: "p1", title: "First" }], action: { event: { name: "open" } } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Analyst" }));
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    expect(onAction.mock.calls.map(([a]) => [a.name, a.context])).toEqual([
      ["select", { id: "analyst" }],
      ["open", { id: "p1" }],
    ]);
  });

  it("draws only safe links: http, https or a path on the site", () => {
    expect(siteLink("/pricing")).toBe("/pricing");
    expect(siteLink("https://example.com/a")).toBe("https://example.com/a");
    for (const bad of ["javascript:alert(1)", "//evil.example.com", "data:text/html,x", "/a b", 3]) expect(siteLink(bad), String(bad)).toBeUndefined();
    draw([
      {
        id: "root",
        component: "Footer",
        groups: [{ items: [{ id: "x", label: "Bad", href: "javascript:alert(1)" }, { id: "y", label: "Docs", href: "/docs" }] }],
      },
    ]);
    expect(screen.queryByRole("link", { name: "Bad" })).toBeNull();
    expect(screen.getByRole("link", { name: "Docs" }).getAttribute("href")).toBe("/docs");
  });

  it("loads an image only from an address the page gives or an origin it allows", () => {
    expect(mediaAddress("https://cdn.example.com/a.png", {})).toBeUndefined();
    expect(mediaAddress("https://cdn.example.com/a.png", { origins: ["https://cdn.example.com"] })).toBe("https://cdn.example.com/a.png");
    expect(mediaAddress("https://other.example.com/a.png", { origins: ["https://cdn.example.com"] })).toBeUndefined();
    expect(mediaAddress("hero", { resolve: (src) => (src === "hero" ? "/img/hero.png" : undefined) })).toBe("/img/hero.png");
    expect(mediaAddress("hero", { resolve: () => "javascript:alert(1)" })).toBeUndefined();

    const media: SurfaceComponent[] = [{ id: "root", component: "Media", src: "hero", alt: "The product" }];
    draw(media);
    expect(screen.getByRole("img", { name: "The product" }).tagName).toBe("DIV");
    cleanup();
    draw(media, (node) => <MediaPolicyProvider policy={{ resolve: () => "/img/hero.png" }}>{node}</MediaPolicyProvider>);
    expect(screen.getByRole("img", { name: "The product" }).getAttribute("src")).toBe("/img/hero.png");
  });

  it("reports which showcase example a person chose", () => {
    const { onControlsChange } = draw(exampleSurface("Showcase"));
    fireEvent.click(screen.getByRole("radio", { name: "Data steward" }));
    expect(onControlsChange).toHaveBeenCalledWith("root", { selected: "steward" });
    expect(screen.getByText("Child steward-view")).toBeTruthy();
  });

  it("draws a callout's text as Markdown, under its kind", () => {
    draw(exampleSurface("Callout"));
    expect(screen.getByRole("complementary", { name: "Warning" })).toBeTruthy();
    expect(screen.getByText("rebuilds every table").tagName).toBe("STRONG");
  });

  it("takes a tone and an alignment on a section and a hero, and refuses another tone by naming the ones there are", () => {
    expect(siteCatalog.validateComponent({ id: "s", component: "Section", heading: "H", tone: "inverse", align: "center", children: [] })).toEqual([]);
    expect(siteCatalog.validateComponent({ id: "h", component: "Hero", title: "H", tone: "muted" })).toEqual([]);
    const refused = siteCatalog.validateComponent({ id: "s", component: "Section", heading: "H", tone: "dark", children: [] });
    expect(refused[0]!.message).toMatch(/default.*muted.*accent.*inverse/);
    expect(siteCatalog.validateComponent({ id: "s", component: "Section", heading: "H", align: "end", children: [] })).not.toEqual([]);
  });

  it("draws a toned section as a band, a figures list with its numbers, and a badge as the recommended card", () => {
    const { container } = draw([
      { id: "root", component: "Column", children: ["hero", "sec"] },
      { id: "hero", component: "Hero", title: "Join", tone: "inverse", children: [] },
      { id: "sec", component: "Section", heading: "Plans", tone: "muted", align: "center", children: ["figs", "plans"] },
      { id: "figs", component: "Figures", label: "Proof", items: [{ value: "200", label: "members" }, { value: "98%", label: "kept" }] },
      { id: "plans", component: "FeatureGrid", items: [{ id: "g", title: "Gold", badge: "Most popular" }] },
    ]);
    expect(container.querySelector(".sf-site-hero")!.getAttribute("data-band")).toBe("inverse");
    const section = container.querySelector(".sf-site-section")!;
    expect(section.getAttribute("data-band")).toBe("muted");
    expect(section.getAttribute("data-align")).toBe("center");
    expect(screen.getByRole("list", { name: "Proof" }).textContent).toBe("200members98%kept");
    expect(screen.getByRole("button", { name: /Gold/ }).textContent).toContain("Most popular");
  });

  it("draws a hero's aside beside its words, finds it in the outline and takes it off", () => {
    const surface = surfaceOf([
      { id: "root", component: "Hero", title: "Plan the work", children: ["go"], aside: "facts" },
      { id: "go", component: "Button", child: "go-label", action: { event: { name: "go" } } },
      { id: "go-label", component: "Text", text: "Go" },
      { id: "facts", component: "Figures", label: "Key figures", items: [{ value: "4x", label: "faster" }, { value: "30s", label: "to start" }] },
    ]);
    expect(surfaceOutline(surface).map((item) => item.id)).toEqual(["root", "go", "go-label", "facts"]);
    const removed = removeComponentMessages(surface, "facts");
    const sent = "messages" in removed ? (removed.messages[0] as { updateComponents: { components: { aside?: string }[] } }) : undefined;
    expect(sent?.updateComponents.components[0]!.aside).toBeUndefined();
    const { container } = draw([
      { id: "root", component: "Hero", title: "Plan the work", aside: "facts", align: "center" },
      { id: "facts", component: "Figures", label: "Key figures", items: [{ value: "4x", label: "faster" }, { value: "30s", label: "to start" }] },
    ]);
    const hero = container.querySelector(".sf-site-hero")!;
    expect(hero.hasAttribute("data-aside")).toBe(true);
    expect(hero.getAttribute("data-align")).toBe("start");
    expect(hero.querySelector(".sf-site-hero-aside")!.textContent).toBe("4xfaster30sto start");
    expect(hero.querySelector(".sf-site-hero-text h1")!.textContent).toBe("Plan the work");
  });

  it("draws plans as a list of articles named by their headings, with figures and rows as description lists", () => {
    const { onAction } = draw([
      { id: "root", component: "Plans", label: "Plans", action: { event: { name: "select" } }, items: [
        { id: "solo", name: "Solo", figures: [{ label: "Monthly price", value: "$0" }], rows: [{ label: "Projects", value: "3" }], cta: "Start free", href: "/start" },
        { id: "team", name: "Team", badge: "Recommended", highlight: true, figures: [{ label: "Monthly price", value: "$12" }], cta: "Choose" },
        { id: "big", name: "Studio", cta: "Choose Studio", href: "https://example.com/studio" },
      ] },
    ]);
    expect(screen.getByRole("list", { name: "Plans" }).querySelectorAll(":scope > li")).toHaveLength(3);
    expect(screen.getByRole("heading", { level: 3, name: "Team" })).toBeTruthy();
    const team = screen.getByRole("article", { name: "Team" });
    expect(team.hasAttribute("data-highlight")).toBe(true);
    expect(team.textContent).toContain("Recommended");
    expect(screen.getByRole("article", { name: "Solo" }).hasAttribute("data-highlight")).toBe(false);
    expect(team.querySelector("dt")!.textContent).toBe("Monthly price");
    expect(team.querySelector("dd")!.textContent).toBe("$12");
    // The button's name adds the plan's unless its words already hold it.
    expect(screen.getByRole("link", { name: "Start free Solo" }).getAttribute("href")).toBe("/start");
    expect(screen.getByRole("link", { name: "Choose Studio" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose Team" }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ context: { id: "team" } }));
  });

  it("refuses a highlight without a badge, two highlights and a fifth plan, in words", () => {
    const plan = (id: string, more: Record<string, unknown> = {}) => ({ id, name: id, ...more });
    const check = (items: unknown[]) => siteCatalog.validateComponent({ id: "p", component: "Plans", items });
    expect(check([plan("a", { highlight: true })])[0]!.message).toMatch(/needs a `badge`/);
    expect(check([plan("a", { highlight: true, badge: "Best" }), plan("b", { highlight: true, badge: "Best" })])[0]!.message).toMatch(/one plan only/);
    expect(check([plan("a"), plan("b"), plan("c"), plan("d"), plan("e")])).not.toEqual([]);
    expect(check([plan("a", { highlight: true, badge: "Best" }), plan("b")])).toEqual([]);
  });

  it("draws steps as an ordered list whose numbers are for the eye only", () => {
    const { container } = draw(exampleSurface("Steps"));
    const list = screen.getByRole("list", { name: "How it works" });
    expect(list.tagName).toBe("OL");
    expect(list.querySelectorAll(":scope > li")).toHaveLength(3);
    for (const marker of container.querySelectorAll(".sf-site-step-marker")) expect(marker.getAttribute("aria-hidden")).toBe("true");
    expect(siteCatalog.validateComponent({ id: "s", component: "Steps", items: [{ title: "Only one" }] })).not.toEqual([]);
  });

  it("draws figures as cards on request, up to six, with a sentence under each", () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ value: `${i + 1}`, label: `Label ${i + 1}`, detail: "A sentence." }));
    const { container } = draw([{ id: "root", component: "Figures", cards: true, items }]);
    expect(container.querySelector(".sf-site-figures")!.hasAttribute("data-cards")).toBe(true);
    expect(container.querySelectorAll(".sf-site-figure-detail")).toHaveLength(6);
    expect(siteCatalog.validateComponent({ id: "f", component: "Figures", items: [...items, items[0]] })).not.toEqual([]);
  });

  it("draws a bar of a name and one button, and a footer of fine print alone", () => {
    draw([
      { id: "root", component: "Column", children: ["nav", "foot"] },
      { id: "nav", component: "NavBar", label: "Plotline", brand: "Plotline", children: ["join"] },
      { id: "join", component: "Button", child: "join-label", variant: "primary", action: { event: { name: "join" } } },
      { id: "join-label", component: "Text", text: "Join" },
      { id: "foot", component: "Footer", note: "Plans are billed monthly." },
    ]);
    expect(screen.getByRole("button", { name: "Join" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
    expect(screen.getByText("Plotline")).toBeTruthy();
    expect(screen.getByText("Plans are billed monthly.")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Site" })).toBeNull();
  });
});
