// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type AppDocument, type AppDocumentPage, parseApp, validateApp } from "@surfaces-ui/document";
import { orderRows, ordersApp } from "./app.fixture.js";
import { AppView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: orderRows } });
/** A host with no router: the location is React state, as a test or a desktop shell would hold it. */
function Host({ start = "/", onAction }: { start?: string; onAction?: (name: string, route: string) => void }) {
  const [location, setLocation] = useState(start);
  return (
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={dataSource}>
        <output data-testid="location">{location}</output>
        <AppView app={ordersApp} catalog={analyticsCatalog} renderers={analyticsRenderers} location={location} onNavigate={setLocation} storage={null} onAction={(a, r) => onAction?.(a.name, r)} />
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
});
