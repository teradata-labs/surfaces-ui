// @vitest-environment jsdom
import { analyticsCatalog } from "@surfaces-ui/spec";
import { act, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { attributeValue, elementComponent } from "./elements.js";
import { type MountedElements, defineElements } from "./index.js";

let mounted: MountedElements | undefined;
afterEach(() => {
  act(() => mounted?.unmount());
  mounted = undefined;
  document.body.innerHTML = "";
});

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));

describe("attributeValue", () => {
  const props = analyticsCatalog.components.Metric!.props as unknown as Record<string, { safeParse(value: unknown): { success: boolean } }>;
  it("keeps words as words, and reads a number, a list or a binding where the prop takes one", () => {
    expect(attributeValue("2024", props.label)).toBe("2024");
    expect(attributeValue("0.9", props.percentile)).toBe(0.9);
    expect(attributeValue('{"@path":"/filters"}', props.filters)).toEqual({ "@path": "/filters" });
    expect(attributeValue('{"@path":"/title"}', props.label)).toEqual({ "@path": "/title" });
    expect(attributeValue('[{"column":"region","op":"eq","values":["West"]}]', props.filters)).toEqual([{ column: "region", op: "eq", values: ["West"] }]);
  });
});

describe("elementComponent", () => {
  it("reads kebab-case attributes as the catalog's props, over the JSON inside, and leaves HTML's own attributes out", () => {
    document.body.innerHTML = `<sf-x id="total" class="big" data-note="x" aria-hidden="false" source-id="page" sql="SELECT * FROM bills" aggregate="sum" label="Total"><script type="application/json">{"column":"amount","label":"From JSON"}</script></sf-x>`;
    const { component, problem } = elementComponent(document.body.firstElementChild!, "total", "Metric", analyticsCatalog);
    expect(problem).toBeUndefined();
    expect(component).toEqual({ id: "total", component: "Metric", sourceId: "page", sql: "SELECT * FROM bills", column: "amount", aggregate: "sum", label: "Total" });
    expect(analyticsCatalog.validateComponent(component)).toEqual([]);
  });

  it("passes an attribute the component does not take on, so the catalog refuses it by name", () => {
    document.body.innerHTML = `<sf-x source-id="page" sql="SELECT 1" aggregate="count" label="Rows" colour="red"></sf-x>`;
    const { component } = elementComponent(document.body.firstElementChild!, "m", "Metric", analyticsCatalog);
    expect(analyticsCatalog.validateComponent(component).map((issue) => issue.message).join(" ")).toMatch(/colour/);
  });
});

describe("defineElements", () => {
  it("draws each element where the page put it, from the page's own rows, and refuses what the catalog does not allow", async () => {
    document.body.innerHTML = `
      <main><h1>Bills</h1>
        <section class="hero"><sf-metric source-id="page" sql="SELECT * FROM bills" column="amount" aggregate="sum" label="Total due"></sf-metric></section>
        <aside><sf-badge text="Up to date" tone="positive"></sf-badge></aside>
        <sf-metric id="broken" source-id="page" sql="SELECT * FROM bills" aggregate="nonsense" label="Broken"></sf-metric>
      </main>
      <script type="application/json" data-sf-table="bills">[{"name":"Power","amount":80},{"name":"Water","amount":30}]</script>`;
    act(() => {
      mounted = defineElements();
    });
    await settle();
    expect(mounted!.tags["sf-data-grid"]).toBe("DataGrid");
    expect(mounted!.tags["sf-column"]).toBeUndefined();
    const hero = document.querySelector(".hero sf-metric")!;
    await waitFor(() => expect(hero.textContent).toContain("110"));
    expect(hero.textContent).toContain("Total due");
    expect(document.querySelector("aside sf-badge")!.textContent).toBe("Up to date");
    expect(document.querySelector("#broken [role=note]")).not.toBeNull();
    expect(document.querySelector("h1")!.textContent).toBe("Bills");
  });

  it("shares one data model: the page's own script writes it, and an element bound to it follows; a changed attribute redraws", async () => {
    document.body.innerHTML = `<p><sf-text id="t" text='{"@path":"/title"}'></sf-text></p><sf-badge id="b" text="Draft"></sf-badge>
      <script type="application/json" data-sf-data>{"title":"First"}</script>`;
    act(() => {
      mounted = defineElements();
    });
    await settle();
    expect(document.querySelector("#t")!.textContent).toBe("First");
    act(() => mounted!.setData("/title", "Second"));
    await waitFor(() => expect(document.querySelector("#t")!.textContent).toBe("Second"));
    expect(mounted!.getData()).toEqual({ title: "Second" });
    document.querySelector("#b")!.setAttribute("text", "Final");
    await settle();
    expect(document.querySelector("#b")!.textContent).toBe("Final");
    const added = document.createElement("sf-badge");
    added.setAttribute("text", "Added later");
    document.body.append(added);
    await settle();
    expect(added.textContent).toBe("Added later");
  });
});

describe("a page's own look", () => {
  it("draws a metric with no card when asked, and gives a theme with no chart colours the ones that lead with its accent", async () => {
    document.body.innerHTML = `<sf-metric plain source-id="page" sql="SELECT * FROM bills" column="amount" aggregate="sum" label="Total due"></sf-metric>
      <script type="application/json" data-sf-table="bills">[{"amount":80}]</script>`;
    const colours = { background: "#F2F6F5", surface: "#E2EAE8", text: "#0E2529", muted: "#48606A", accent: "#0B5D6B", onAccent: "#FFFFFF" };
    act(() => {
      mounted = defineElements({ theme: { name: "Pier Head", radius: 2, font: "system", density: "comfortable", light: colours, dark: colours }, mode: "light" });
    });
    await settle();
    await waitFor(() => expect(document.querySelector("sf-metric .sf-metric")!.hasAttribute("data-plain")).toBe(true));
    // The first series is the accent itself, and the rest are from the tested hues.
    const css = document.querySelector("style[data-sf-theme]")!.textContent!.toUpperCase();
    expect(css).toMatch(/--SF-SERIES-1:\s*#0B5D6B/);
    expect(css).toMatch(/--SF-SERIES-4:\s*#/);
  });
});

describe("components of the page's own", () => {
  const draws: Record<string, unknown>[] = [];
  let cleared = 0;
  const RouteMap = {
    props: { route: { type: "string" }, zoom: { type: "number" } },
    required: ["route"],
    draw(box: HTMLElement, props: Record<string, unknown>, api: { setData(path: string, value: unknown): void }) {
      draws.push(props);
      box.innerHTML = `<button type="button">Map of ${String(props.route)} at ${String(props.zoom ?? 6)}</button>`;
      box.querySelector("button")!.onclick = () => api.setData("/route", "Skerry");
      return () => {
        cleared += 1;
      };
    },
  };

  it("draws one as an element with plain DOM: attributes checked, bindings read, the shared model written", async () => {
    draws.length = 0;
    cleared = 0;
    document.body.innerHTML = `<sf-route-map id="map" route='{"@path":"/route"}' zoom="8"></sf-route-map>
      <sf-text id="t" text='{"@path":"/route"}'></sf-text>
      <sf-route-map id="bad" route="North Light" zoom="far"></sf-route-map>
      <sf-route-map id="extra" route="North Light" colour="red"></sf-route-map>`;
    act(() => {
      mounted = defineElements({ data: { route: "North Light" }, components: { RouteMap } });
    });
    await settle();
    expect(mounted!.tags["sf-route-map"]).toBe("RouteMap");
    const map = document.querySelector("#map")!;
    expect(map.textContent).toBe("Map of North Light at 8");
    expect(draws.at(-1)).toEqual({ route: "North Light", zoom: 8 });
    expect(document.querySelector("#bad [role=note]")).not.toBeNull();
    expect(document.querySelector("#extra [role=note]")).not.toBeNull();
    const before = draws.length;
    // A write elsewhere in the model redraws nothing here.
    act(() => mounted!.setData("/other", 1));
    await settle();
    expect(draws.length).toBe(before);
    act(() => map.querySelector("button")!.click());
    await waitFor(() => expect(map.textContent).toBe("Map of Skerry at 8"));
    expect(document.querySelector("#t")!.textContent).toBe("Skerry");
    expect(cleared).toBeGreaterThan(0);
  });

  it("draws one with a React renderer, which reads its props and writes the shared model", async () => {
    const Tide = {
      props: { port: { type: "string" } },
      required: ["port"],
      render: ({ props, setData }: { props: Record<string, unknown>; setData(path: string, value: unknown): void }) =>
        createElement("button", { type: "button", onClick: () => setData("/port", "Castlebay") }, `Tide at ${String(props.port)}`),
    };
    document.body.innerHTML = `<sf-tide id="tide" port='{"@path":"/port"}'></sf-tide><sf-text id="t" text='{"@path":"/port"}'></sf-text><sf-tide id="bad"></sf-tide>`;
    act(() => {
      mounted = defineElements({ data: { port: "Oban" }, components: { Tide: Tide as never } });
    });
    await settle();
    const tide = document.querySelector("#tide")!;
    expect(tide.textContent).toBe("Tide at Oban");
    expect(document.querySelector("#bad [role=note]")).not.toBeNull();
    act(() => tide.querySelector("button")!.click());
    await waitFor(() => expect(tide.textContent).toBe("Tide at Castlebay"));
    expect(document.querySelector("#t")!.textContent).toBe("Castlebay");
  });

  it("refuses a name the catalog has, a name that is no tag, a component with nothing to draw it and one that holds children", () => {
    const draw = () => undefined;
    expect(() => defineElements({ components: { Chart: { draw } } })).toThrow(/Chart/);
    expect(() => defineElements({ components: { "route-map": { draw } } })).toThrow(/not a component name/);
    expect(() => defineElements({ components: { RouteMap: {} } })).toThrow(/draw function/);
    expect(() => defineElements({ components: { Shelf: { props: { children: { type: "array" } }, draw } } })).toThrow(/children/);
    expect(() => defineElements({ components: { RouteMap: { required: ["route"], draw } } })).toThrow(/route/);
  });
});

describe("toElements", () => {
  it("writes every catalog example as a tag that reads back as the same component", async () => {
    const { toElements } = await import("@surfaces-ui/spec");
    const lost: string[] = [];
    for (const [name, definition] of Object.entries(analyticsCatalog.components)) {
      if ("children" in definition.props || "child" in definition.props) continue;
      const example = definition.example as { id: string; component: string };
      const box = document.createElement("div");
      box.innerHTML = toElements([example], { root: example.id });
      const read = elementComponent(box.firstElementChild!, example.id, name, analyticsCatalog).component;
      if (JSON.stringify(Object.entries(read).sort()) !== JSON.stringify(Object.entries(example).sort())) lost.push(name);
    }
    expect(lost).toEqual([]);
  });
});
