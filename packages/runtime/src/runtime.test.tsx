// @vitest-environment jsdom
import { A2UI_VERSION, type AppDocument, type PageDocument, action, childList, dataBinding, defineCatalog, dynamicString, pageSurface } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type AppNavProps, AppView, type ComponentRenderer, type ImageScopeProps, SurfaceView, type ThemeScopeProps, useAppLinks, useImageResolver } from "./index.js";

afterEach(cleanup);

// A team's own catalog and its renderers in plain HTML: nothing here comes from @surfaces-ui/components.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Entry: { description: "A text box.", props: { label: z.string(), value: dataBinding }, example: { id: "e", component: "Entry", label: "Name", value: { "@path": "/name" } } },
    Press: { description: "A button.", props: { label: z.string(), action }, events: { press: { description: "When pressed." } }, example: { id: "p", component: "Press", label: "Go", action: { event: { name: "go" } } } },
    Picture: { description: "An image by name.", props: { src: z.string(), alt: z.string() }, example: { id: "i", component: "Picture", src: "logo", alt: "Logo" } },
    Jump: { description: "A link to a route.", props: { text: z.string(), to: z.string() }, example: { id: "j", component: "Jump", text: "Home", to: "/" } },
  },
});

function Picture({ src, alt }: { src: string; alt: string }) {
  const resolve = useImageResolver();
  const address = resolve?.(src);
  return address ? <img src={address} alt={alt} /> : <span>{alt}</span>;
}

function Jump({ text, to }: { text: string; to: string }) {
  const links = useAppLinks();
  return (
    <a href={links?.href(to) ?? to} onClick={(event) => (event.preventDefault(), links?.go(to))}>
      {text}
    </a>
  );
}

const renderers: Record<string, ComponentRenderer> = {
  Stack: ({ component, children }) => <div>{children(component.children)}</div>,
  Words: ({ props }) => <p>{String(props.text ?? "")}</p>,
  Entry: ({ props, component, setData }) => (
    <label>
      {String(props.label)}
      <input value={String(props.value ?? "")} onChange={(event) => setData(component.value, event.target.value)} />
    </label>
  ),
  Press: ({ props, component, dispatch }) => (
    <button type="button" onClick={() => dispatch(component.action)}>
      {String(props.label)}
    </button>
  ),
  Picture: ({ props }) => <Picture src={String(props.src)} alt={String(props.alt)} />,
  Jump: ({ props }) => <Jump text={String(props.text)} to={String(props.to)} />,
};

const page = (id: string, components: PageDocument["components"], more: Partial<PageDocument> = {}): PageDocument => ({ id, title: id, catalogId: catalog.id, a2ui: A2UI_VERSION, components, ...more });

describe("SurfaceView with a team's own components", () => {
  it("draws the catalog's components, binds an input to the data model and sends a declared event", () => {
    const onAction = vi.fn();
    const surface = pageSurface(
      page(
        "p",
        [
          { id: "root", component: "Stack", children: ["hello", "name", "go"] },
          { id: "hello", component: "Words", text: { "@call": "formatString", args: { value: "Hello ${/name|you}" } } },
          { id: "name", component: "Entry", label: "Name", value: { "@path": "/name" } },
          { id: "go", component: "Press", label: "Go", action: { event: { name: "go", context: { name: { "@path": "/name" } } } } },
        ],
        { data: {} },
      ),
    );
    render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} onAction={onAction} />);
    expect(screen.getByText("Hello you")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
    expect(screen.getByText("Hello Ada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ name: "go", context: { name: "Ada" } }));
  });

  it("brings a component of the page into view and hands it focus when a control jumps to it", () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      const surface = pageSurface(
        page("landing", [
          { id: "root", component: "Stack", children: ["join", "intro", "how"] },
          { id: "join", component: "Press", label: "Start earning", action: { functionCall: { "@call": "scrollTo", args: { id: "how" } } } },
          { id: "intro", component: "Words", text: "Points on every cup." },
          { id: "how", component: "Words", text: "Ask at the counter to join." },
        ]),
      );
      const { container } = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} />);
      // Only what a control jumps to gets a box of its own.
      const anchors = container.querySelectorAll("[data-sf-anchor]");
      expect([...anchors].map((element) => element.getAttribute("data-sf-anchor"))).toEqual(["how"]);
      fireEvent.click(screen.getByRole("button", { name: "Start earning" }));
      expect(scrolled).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(anchors[0]);
      expect(anchors[0]!.textContent).toBe("Ask at the counter to join.");
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("draws a notice, not the component, for one the catalog does not have", () => {
    const onProblem = vi.fn();
    const surface = pageSurface(page("p", [{ id: "root", component: "Stack", children: ["x"] }, { id: "x", component: "Chart", sql: "SELECT 1" } as never]));
    const { container } = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} onProblem={onProblem} />);
    expect(container.querySelector(".sf-surface-notice")).toBeTruthy();
    expect(onProblem).toHaveBeenCalledWith(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("has no theme of its own: a theme request goes to themeScope, and without one the surface is drawn as it is", () => {
    const surface = pageSurface(page("p", [{ id: "root", component: "Words", text: "Themed" }], { theme: { accent: "#0b6e4f" } }));
    const plain = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} />);
    expect(plain.container.firstElementChild!.className).toContain("sf-surface");
    // No element sets a `--sf-` variable: nothing of the library's theme is applied.
    expect(plain.container.innerHTML).not.toContain("--sf-");
    plain.unmount();

    const Theme = ({ request, children }: ThemeScopeProps) => <div data-accent={request.accent}>{children}</div>;
    const themed = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} themeScope={Theme} />);
    expect(themed.container.querySelector("[data-accent='#0b6e4f'] .sf-surface")).toBeTruthy();
  });

  it("gives resolveImage to renderers (useImageResolver) and to the host's own provider (imageScope)", () => {
    const surface = pageSurface(page("p", [{ id: "root", component: "Picture", src: "logo", alt: "Acme" }]));
    const none = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} />);
    // With no resolver nothing an agent named is loaded: the description stands in.
    expect(none.container.querySelector("img")).toBeNull();
    expect(screen.getByText("Acme")).toBeTruthy();
    none.unmount();

    const scope = vi.fn(({ children }: ImageScopeProps) => <section data-images>{children}</section>);
    const { container } = render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} resolveImage={(src) => (src === "logo" ? "/assets/logo.png" : undefined)} imageScope={scope} />);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/assets/logo.png");
    expect(container.querySelector("[data-images] .sf-surface")).toBeTruthy();
    expect(scope.mock.calls[0]![0].resolve("logo")).toBe("/assets/logo.png");
  });
});

const app: AppDocument = {
  id: "shop",
  title: "Shop",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  state: { name: { type: "string", default: "" } },
  nav: [
    { label: "Home", to: "/" },
    { label: "Help", to: "/help" },
  ],
  pages: [
    {
      route: "/",
      page: page("home", [
        { id: "root", component: "Stack", children: ["name", "open"] },
        { id: "name", component: "Entry", label: "Name", value: { "@path": "/app/name" } },
        { id: "open", component: "Press", label: "Open 7", action: { functionCall: { "@call": "navigate", args: { to: "/items/[id]", values: { id: "7" } } } } },
      ]),
    },
    {
      route: "/items/[id]",
      page: page("item", [
        { id: "root", component: "Stack", children: ["what", "back"] },
        { id: "what", component: "Words", text: { "@call": "formatString", args: { value: "Item ${/@route/id} for ${/app/name}" } } },
        { id: "back", component: "Jump", text: "Back", to: "/" },
      ]),
    },
    { route: "/help", page: page("help", [{ id: "root", component: "Words", text: "Help" }]) },
  ],
};

function Host(props: { nav?(props: AppNavProps): React.ReactNode }) {
  const [location, setLocation] = useState("/");
  return <AppView app={app} catalog={catalog} renderers={renderers} location={location} onNavigate={setLocation} href={(to) => `#${to}`} storage={null} {...props} />;
}

describe("AppView with a team's own components", () => {
  it("draws navigation as a plain list of links when the host gives none, with the current page marked", () => {
    render(<Host />);
    const nav = screen.getByRole("navigation", { name: "Shop" });
    expect([...nav.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["Home", "#/", "page"],
      ["Help", "#/help", null],
    ]);
    fireEvent.click(screen.getByRole("link", { name: "Help" }));
    expect(screen.getByText("Help", { selector: "p" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Help" }).getAttribute("aria-current")).toBe("page");
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("hands the navigation to the host's nav, and carries shared state and route values between pages", () => {
    const nav = vi.fn(({ items, go, title }: AppNavProps) => (
      <menu aria-label={title}>
        {items.map((item) => (
          <li key={item.to}>
            <button type="button" aria-pressed={item.current} onClick={() => go(item.to)}>
              {item.label}
            </button>
          </li>
        ))}
      </menu>
    ));
    render(<Host nav={nav} />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("button", { name: "Home" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Open 7" }));
    expect(screen.getByText("Item 7 for Ada")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Back" }));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ada");
  });
});
