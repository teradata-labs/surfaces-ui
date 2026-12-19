// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { siteCatalog } from "../site.js";
import { type AppDocument, type AppDocumentPage, parseApp, validateApp } from "@surfaces-ui/document";
import { orderRows, ordersApp } from "./app.fixture.js";
import { AppView, analyticsRenderers, siteRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: orderRows } });
/** A host with no router: the location is React state, as a test or a desktop shell would hold it. */
function Host({ start = "/", onAction, app = ordersApp, pageClassName }: { start?: string; onAction?: (name: string, route: string) => void; app?: AppDocument; pageClassName?: (shown: { route: string }) => string | undefined }) {
  const [location, setLocation] = useState(start);
  return (
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={dataSource}>
        <output data-testid="location">{location}</output>
        <AppView app={app} pageClassName={pageClassName} catalog={analyticsCatalog} renderers={analyticsRenderers} location={location} onNavigate={setLocation} storage={null} onAction={(a, r) => onAction?.(a.name, r)} />
      </DataSourceProvider>
    </ThemeProvider>
  );
}
const where = () => screen.getByTestId("location").textContent;

describe("an app document", () => {
  it("passes validateApp and parseApp", () => {
    expect(validateApp(ordersApp, analyticsCatalog)).toEqual([]);
    expect("app" in parseApp(JSON.parse(JSON.stringify(ordersApp)))).toBe(true);
  });

  it("reports a broken link, a missing route value and an undeclared value", () => {
    const broken: AppDocument = structuredClone(ordersApp);
    const orderPage = (broken.pages[2] as AppDocumentPage).page;
    orderPage.components = orderPage.components.map((c) => (c.id === "back" ? { ...c, url: "/ordres" } : c));
    const ordersPage = (broken.pages[1] as AppDocumentPage).page;
    ordersPage.components = ordersPage.components.map((c) =>
      c.id === "grid" ? { ...c, action: { functionCall: { "@call": "navigate", args: { to: "/orders/[id]" } } }, filters: { "@path": "/app/filter" } } : c,
    );
    broken.nav!.push({ label: "Gone", to: "/gone" });
    const messages = validateApp(broken, analyticsCatalog).map((i) => i.message);
    expect(messages).toContain('"/ordres" is not a route of this app. Routes: /, /orders, /orders/[id], /visits/new.');
    expect(messages).toContain('"/orders/[id]" needs values.id.');
    expect(messages).toContain("/app/filter is not declared in the app's state.");
    expect(messages.some((m) => m.startsWith('"/gone" is not a route'))).toBe(true);
    expect("problems" in parseApp({ id: "x" })).toBe(true);
  });

  it("runs: navigation, a row opening its record, a link back, and a form that moves on", async () => {
    render(<Host />);
    expect(screen.getByRole("heading", { name: "Overview" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Orders" }));
    expect(where()).toBe("/orders");
    fireEvent.click(await screen.findByText("Grace"));
    expect(where()).toBe("/orders/B-2");
    expect(await screen.findByText("Grace in South: 80")).toBeTruthy();
    expect(screen.queryByText(/Ada in/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Order B-2" })).toBeTruthy();
    // The page is focused after the move, so a keyboard is not left on a row that is gone.
    expect(document.activeElement?.tagName).toBe("MAIN");

    fireEvent.click(screen.getByRole("link", { name: "Back to orders" }));
    expect(where()).toBe("/orders");

    fireEvent.click(screen.getByRole("button", { name: "New visit" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Store/ }), { target: { value: "Leeds" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Submit|Send|Save/ })));
    await waitFor(() => expect(where()).toBe("/orders"));
  });

  it("keeps a value in the address, and reads it back from a shared link", async () => {
    render(<Host />);
    fireEvent.click(screen.getByRole("radio", { name: "South" }));
    await waitFor(() => expect(where()).toBe("/?region=South"));
    expect(screen.getByText("Region: South")).toBeTruthy();
    // Navigating keeps it in the address.
    fireEvent.click(screen.getByRole("button", { name: "Orders" }));
    expect(where()).toBe("/orders?region=South");
    cleanup();

    render(<Host start="/?region=North" />);
    expect(screen.getByText("Region: North")).toBeTruthy();
  });

  it("says when no page is on an address", () => {
    const onAction = vi.fn();
    render(<Host start="/nowhere" onAction={onAction} />);
    expect(screen.getByRole("alert").textContent).toContain("There is no page at /nowhere.");
    fireEvent.click(screen.getByRole("link", { name: "Go to the start" }));
    expect(where()).toBe("/");
  });

  /** The overview with a side navigation of its own, and a button that opens the orders for one region. */
  const withNavOnPage = (href = "/orders", values: Record<string, unknown> = { region: "South" }): AppDocument => {
    const app: AppDocument = structuredClone(ordersApp);
    delete app.nav;
    const overview = (app.pages[0] as AppDocumentPage).page;
    overview.components = [
      ...overview.components.map((c) => (c.id === "root" ? { ...c, children: ["side", "heading", "revenue", "pick", "picked", "south"] } : c)),
      { id: "side", component: "SideNav", label: "Pages", groups: [{ items: [{ id: "overview", label: "Overview", href: "/" }, { id: "orders", label: "All orders", href }, { id: "docs", label: "Docs", href: "https://example.com/docs" }] }], current: "overview" },
      { id: "south", component: "Button", child: "south-label", action: { functionCall: { "@call": "navigate", args: { to: "/orders", values } } } },
      { id: "south-label", component: "Text", text: "Orders in the south" },
    ];
    return app;
  };

  it("follows a side navigation item whose href is a route, in place", () => {
    const app = withNavOnPage();
    expect(validateApp(app, analyticsCatalog)).toEqual([]);
    render(<Host app={app} />);
    const item = screen.getByRole("link", { name: "All orders" });
    expect(item.getAttribute("href")).toBe("/orders");
    // A web address is still a plain link.
    expect(screen.getByRole("link", { name: "Docs" }).getAttribute("href")).toBe("https://example.com/docs");
    // A click meant for a new tab is the browser's.
    fireEvent.click(item, { metaKey: true });
    expect(where()).toBe("/");
    expect(fireEvent.click(item)).toBe(false);
    expect(where()).toBe("/orders");
  });

  it("reports a side navigation item that goes to no route", () => {
    const messages = validateApp(withNavOnPage("/ordres"), analyticsCatalog);
    expect(messages).toEqual([{ path: "/pages/0/page/side/groups/0/items/1/href", message: '"/ordres" is not a route of this app. Routes: /, /orders, /orders/[id], /visits/new.' }]);
  });

  it("carries a value kept in the address with a navigate", async () => {
    render(<Host app={withNavOnPage()} />);
    fireEvent.click(screen.getByRole("button", { name: "Orders in the south" }));
    expect(where()).toBe("/orders?region=South");
    cleanup();
    // Going on with an empty value clears it.
    render(<Host app={withNavOnPage("/orders", { region: "" })} start="/?region=North" />);
    fireEvent.click(screen.getByRole("button", { name: "Orders in the south" }));
    expect(where()).toBe("/orders");
  });

  it("refuses a navigate that carries a value the app does not keep in the address", () => {
    const messages = validateApp(withNavOnPage("/orders", { filters: [], area: "South" }), analyticsCatalog).map((i) => i.message);
    expect(messages).toEqual(['"/orders" takes no filters or area. A value with no bracket in the route is carried only when the app\'s state declares it with `keep: "url"`.']);
  });

  it("puts the host's class for a page on that page's surface", () => {
    render(<Host pageClassName={({ route }) => (route === "/orders" ? "wide" : undefined)} />);
    expect(document.querySelector(".sf-surface")!.classList.contains("wide")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Orders" }));
    expect(document.querySelector(".sf-surface")!.classList.contains("wide")).toBe(true);
  });
});
describe("a website", () => {
  it("puts its navigation across the top as a NavBar, with the pages beneath", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    const site: AppDocument = {
      id: "shop",
      title: "Fieldstone",
      catalogId: siteCatalog.id,
      a2ui: "v1.0",
      nav: [{ label: "Home", to: "/" }, { label: "Pricing", to: "/pricing" }],
      pages: [
        { route: "/", page: { id: "home", title: "Home", catalogId: siteCatalog.id, a2ui: "v1.0", components: [{ id: "root", component: "Hero", title: "Welcome" }] } },
        { route: "/pricing", page: { id: "pricing", title: "Pricing", catalogId: siteCatalog.id, a2ui: "v1.0", components: [{ id: "root", component: "Hero", title: "Plans" }] } },
      ],
    };
    expect(validateApp(site, siteCatalog)).toEqual([]);
    function SiteHost() {
      const [location, setLocation] = useState("/");
      return (
        <ThemeProvider storage={null}>
          <AppView app={site} catalog={siteCatalog} renderers={siteRenderers} location={location} onNavigate={setLocation} storage={null} />
        </ThemeProvider>
      );
    }
    const { container } = render(<SiteHost />);
    expect(container.querySelector(".sf-app-site .sf-navbar")).not.toBeNull();
    expect(container.querySelector(".sf-sidenav-text")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Fieldstone" });
    expect(nav.textContent).not.toContain("More");
    fireEvent.click(screen.getByRole("button", { name: "Pricing" }));
    expect(screen.getByRole("heading", { name: "Plans" })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
