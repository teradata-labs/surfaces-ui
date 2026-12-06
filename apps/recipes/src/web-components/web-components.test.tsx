// @vitest-environment jsdom
import path from "node:path";
import { approvalDigest } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { supportDesk } from "../mui-components/desk.js";
import { App } from "./App.js";
import "./mount.js";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.location.hash = "";
});

// The elements keep their insides in open shadow roots; these reach in the way a person's screen reader does.
const inside = (host: Element, selector: string) => host.shadowRoot!.querySelector(selector) as HTMLElement;
const field = (root: ParentNode, label: string) => [...root.querySelectorAll("desk-field")].find((f) => f.getAttribute("label") === label)!;
const type = (host: Element, value: string) => {
  const box = inside(host, "input, textarea") as HTMLInputElement;
  fireEvent.input(box, { target: { value } });
};
const press = (root: ParentNode, label: string) => {
  const button = [...root.querySelectorAll("desk-button")].find((b) => b.textContent?.trim() === label)!;
  fireEvent.click(inside(button, "button"));
};
const live = (root: ParentNode = document) => root.querySelector(".sf-app-live")!.textContent!.trim();

async function open() {
  const desk = supportDesk();
  const { operations: definitions } = await desk.operations.listOperations({});
  render(<App operations={desk.operations} operationDefinitions={definitions} digest={approvalDigest} />);
  await screen.findByRole("heading", { name: "Add a note to an order" });
  return desk;
}

describe("an app drawn with web components", () => {
  it("draws the MUI recipe's document with custom elements, and adds a note through them", async () => {
    const desk = await open();
    const order = field(document, "Order number");
    // React 19 set the element's attributes, and the element drew a real, labelled input in its shadow root.
    expect(order.getAttribute("required")).toBe("");
    const box = inside(order, "input") as HTMLInputElement;
    expect(inside(order, "label").textContent).toContain("Order number");
    expect(inside(order, "label").getAttribute("for")).toBe(box.id);
    type(order, "1002");
    type(field(document, "Note"), "Customer will call back after five.");
    // The app's state followed the element's `desk-input` events, and is kept in the address.
    await waitFor(() => expect(window.location.hash).toContain("orderId=1002"));
    expect(order.getAttribute("value")).toBe("1002");
    press(document, "Add note");
    await waitFor(() => expect(live()).toBe("Note added to order 1002."));
    expect(desk.orders.get("1002")!.notes).toEqual([{ by: "Ana Ruiz", note: "[Call back] Customer will call back after five." }]);
  });

  it("shows the server's refusal inside the element at the field it named, and moves focus there", async () => {
    const desk = await open();
    const order = field(document, "Order number");
    type(order, "abc");
    type(field(document, "Note"), "Second note");
    press(document, "Add note");
    await waitFor(() => expect(order.getAttribute("error")).toBe("Not in the expected format."));
    const box = inside(order, "input");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(inside(order, ".note").textContent).toBe("Not in the expected format.");
    await waitFor(() => expect(order.shadowRoot!.activeElement).toBe(box));
    expect([...desk.orders.values()].flatMap((o) => o.notes)).toEqual([]);
  });

  it("asks in <desk-confirm> before a change that cannot be undone, with a reason and the word typed", async () => {
    const desk = await open();
    fireEvent.click(screen.getByRole("link", { name: "Review flags" }));
    await screen.findByRole("heading", { name: "Review flags" });
    type(field(document, "Order number"), "1001");
    press(document, "Clear flag");
    const confirm = document.querySelector("desk-confirm")!;
    const dialog = inside(confirm, "dialog");
    await waitFor(() => expect(dialog.hasAttribute("open")).toBe(true));
    expect(inside(confirm, "h2").textContent).toBe("Clear flag?");
    expect(inside(confirm, ".warning").hidden).toBe(false);
    const allow = inside(confirm, ".yes");
    expect(inside(allow, "button").getAttribute("aria-disabled")).toBe("true");
    press(confirm.shadowRoot!, "Allow");
    expect(desk.orders.get("1001")!.flagged).toBe(true);
    type(inside(confirm, ".reason"), "Refund done.");
    type(inside(confirm, ".word"), "confirm");
    expect(inside(allow, "button").getAttribute("aria-disabled")).toBe("false");
    press(confirm.shadowRoot!, "Allow");
    await waitFor(() => expect(live()).toBe("Cleared the flag on order 1001."));
    expect(desk.orders.get("1001")!.flagged).toBe(false);
    expect(desk.operations.runs()[0]).toMatchObject({ operationId: "clear-flag" });
  });

  it("runs as one element, <desk-app>, drawn into its own shadow root", async () => {
    const app = document.createElement("desk-app");
    document.body.append(app);
    await waitFor(() => expect(app.shadowRoot!.querySelector("h1")?.textContent).toBe("Add a note to an order"));
    // The page's own markup holds only the element; everything else is inside it.
    expect(document.body.querySelectorAll("h1, input, desk-field")).toHaveLength(0);
    const root = app.shadowRoot!;
    type(field(root, "Order number"), "1003");
    type(field(root, "Note"), "Left a voicemail.");
    press(root, "Add note");
    await waitFor(() => expect(live(root)).toBe("Note added to order 1003."));
  });

  it("bundles with no module of @surfaces-ui/components, icons or spec, and no component library", async () => {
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
    expect(modules.filter((id) => /@surfaces-ui\/(components|icons|spec)|@mui|@emotion|echarts|codemirror/.test(id))).toEqual([]);
  }, 180_000);
});
