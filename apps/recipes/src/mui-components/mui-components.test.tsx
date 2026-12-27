// @vitest-environment jsdom
import path from "node:path";
import { approvalDigest } from "@surfaces-ui/data";
import { appAgentPrompt, validateApp } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App.js";
import { deskApp } from "./deskApp.js";
import { muiCatalog } from "./catalog.js";
import { supportDesk } from "./desk.js";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

async function open() {
  const desk = supportDesk();
  const { operations: definitions } = await desk.operations.listOperations({});
  render(<App operations={desk.operations} operationDefinitions={definitions} digest={approvalDigest} />);
  await screen.findByRole("heading", { name: "Add a note to an order" });
  return { desk, definitions };
}
const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();

describe("an app drawn with MUI", () => {
  it("passes validateApp against the MUI catalog and the desk's operations", async () => {
    const { operations } = await supportDesk().operations.listOperations({});
    expect(validateApp(deskApp, muiCatalog, { operations })).toEqual([]);
    const wrong = structuredClone(deskApp);
    ((wrong.pages[0] as { page: { components: { component: string }[] } }).page.components[1]!).component = "DataGrid";
    expect(validateApp(wrong, muiCatalog).map((p) => p.message).join(" ")).toMatch(/DataGrid/);
    // The prompt the app was written from names MUI's components and the desk's operations, and nothing of ours.
    const prompt = appAgentPrompt(muiCatalog, { operations });
    expect(prompt).toContain("add-order-note");
    expect(prompt).not.toMatch(/DataGrid|FilterBar/);
  });

  it("adds a note from MUI's text fields and button, and shows a refusal at the field the server named", async () => {
    const { desk } = await open();
    expect(screen.getByRole("navigation", { name: "Support desk" })).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: /Order number/ }), { target: { value: "1002" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Note/ }), { target: { value: "Customer will call back after five." } });
    // The order number is app state kept in the address, so a link opens on the same order.
    await waitFor(() => expect(window.location.hash).toContain("orderId=1002"));
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(live()).toBe("Note added to order 1002."));
    expect(desk.orders.get("1002")!.notes).toEqual([{ by: "Ana Ruiz", note: "[Call back] Customer will call back after five." }]);

    fireEvent.change(screen.getByRole("textbox", { name: /Order number/ }), { target: { value: "abc" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Note/ }), { target: { value: "Second note" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Fix the fields marked|Nothing ran/);
    const order = screen.getByRole("textbox", { name: /Order number/ });
    expect(order.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Not in the expected format.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(order));
    expect(desk.orders.get("1002")!.notes).toHaveLength(1);
  });

  it("asks in MUI's Dialog before a run that cannot be undone, with a reason and the word typed", async () => {
    const { desk } = await open();
    fireEvent.click(screen.getByRole("link", { name: "Review flags" }));
    await screen.findByRole("heading", { name: "Review flags" });
    fireEvent.change(screen.getByRole("textbox", { name: /Order number/ }), { target: { value: "1001" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear flag" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("This cannot be undone.")).toBeTruthy();
    const allow = within(dialog).getByRole("button", { name: "Allow" });
    expect(allow.getAttribute("aria-disabled")).toBe("true");
    fireEvent.change(within(dialog).getByRole("textbox", { name: /Reason/ }), { target: { value: "Refund done." } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: /confirm/ }), { target: { value: "confirm" } });
    expect(allow.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(allow);
    await waitFor(() => expect(live()).toBe("Cleared the flag on order 1001."));
    expect(desk.orders.get("1001")!.flagged).toBe(false);
    // The run is in the backend's log, with who approved it and why; never the argument values.
    const [run] = desk.operations.runs();
    expect(run).toMatchObject({ operationId: "clear-flag" });
  });

  it("bundles MUI with no module of @surfaces-ui/components, icons or spec", async () => {
    const here = import.meta.dirname;
    const result = await build({
      configFile: false,
      root: here,
      logLevel: "silent",
      define: { "process.env.NODE_ENV": '"production"' },
      build: { write: false, minify: true, lib: { entry: path.join(here, "App.tsx"), formats: ["es"], fileName: "app" }, rollupOptions: { output: { inlineDynamicImports: true } } },
    });
    const output = (Array.isArray(result) ? result : [result]).flatMap((r) => ("output" in r ? r.output : []));
    const modules = output.flatMap((item) => (item.type === "chunk" ? Object.keys(item.modules) : [])).map((id) => id.replace(/\\/g, "/"));
    const ours = [...new Set(modules.map((id) => /\/packages\/([^/]+)\//.exec(id)?.[1]).filter(Boolean))].sort();
    expect(ours).toEqual(["document", "runtime", "trace"]);
    expect(modules.some((id) => id.includes("@mui/material"))).toBe(true);
    expect(modules.filter((id) => /@surfaces-ui\/(components|icons|spec)|echarts|codemirror/.test(id))).toEqual([]);
  }, 180_000);
});
