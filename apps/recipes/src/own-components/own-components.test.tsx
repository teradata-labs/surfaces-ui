// @vitest-environment jsdom
import path from "node:path";
import { A2UI_VERSION, type AppDocument, appAgentPrompt, catalogPrompt, validateApp } from "@surfaces-ui/document";
import { AppView, RUN_STATUS, type RunOperations } from "@surfaces-ui/runtime";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App.js";
import { ticketsApp } from "./ticketsApp.js";
import { acmeCatalog } from "./catalog.js";
import { acmeRenderers } from "./renderers.js";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("an app document drawn with a team's own components", () => {
  it("passes validateApp against the team's catalog, and a wrong component is refused by name", () => {
    expect(validateApp(ticketsApp, acmeCatalog)).toEqual([]);
    const wrong = structuredClone(ticketsApp);
    (wrong.pages[2] as { page: { components: { component: string }[] } }).page.components[1]!.component = "Chart";
    expect(validateApp(wrong, acmeCatalog).map((p) => p.message).join(" ")).toMatch(/Chart/);
  });

  it("draws the page on the route with plain HTML, shares a value between pages and reads one from the address", async () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Tickets" })).toBeTruthy();
    // The team's own navigation, with the current page marked.
    expect(screen.getByRole("link", { name: "Tickets" }).getAttribute("aria-current")).toBe("page");
    // The document's theme request reached the team's own theme scope.
    expect(document.querySelector<HTMLElement>(".acme-theme")!.style.getPropertyValue("--acme-accent")).toBe("#0b6e4f");

    fireEvent.change(screen.getByLabelText("Owner"), { target: { value: "Ada" } });
    // A value declared keep: "url" goes into the address.
    await waitFor(() => expect(window.location.hash).toBe("#/?owner=Ada"));

    fireEvent.click(screen.getByRole("button", { name: "Open ticket 7" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ticket 7" })).toBeTruthy());
    expect(screen.getByText("Owner: Ada")).toBeTruthy();
    expect(window.location.hash).toBe("#/tickets/7?owner=Ada");

    fireEvent.click(screen.getByRole("link", { name: "About" }));
    await waitFor(() => expect(screen.getByText("Drawn with Acme's own components.")).toBeTruthy());
    // Nothing of Surfaces UI's own look is on the page: no SideNav, no component class of ours inside the surface.
    expect(document.querySelector(".sf-sidenav, [class^='sf-a2-']")).toBeNull();
  });

  it("runs an operation from the team's own button, and the team's own inputs show what the server refused", async () => {
    const notes: AppDocument = {
      id: "notes",
      title: "Notes",
      catalogId: acmeCatalog.id,
      a2ui: A2UI_VERSION,
      operations: ["add-note"],
      pages: [
        {
          route: "/",
          page: {
            id: "home",
            title: "Add a note",
            catalogId: acmeCatalog.id,
            a2ui: A2UI_VERSION,
            data: { order: "", note: "" },
            components: [
              { id: "root", component: "Stack", children: ["order", "note", "add"] },
              { id: "order", component: "Entry", label: "Order", value: { "@path": "/order" } },
              { id: "note", component: "Entry", label: "Note", value: { "@path": "/note" } },
              { id: "add", component: "Press", label: "Add note", action: { functionCall: { "@call": "run", args: { operation: "add-note", args: { order_id: { "@path": "/order" }, note: { "@path": "/note" } }, then: { "@call": "setValue", args: { path: "/note", value: "" } } } } } },
            ],
          },
        },
      ],
    };
    expect(validateApp(notes, acmeCatalog, { operations: [{ id: "add-note", args: [{ name: "order_id", required: true }, { name: "note", required: true }] }] })).toEqual([]);
    // The team's backend: a number is an order, anything else is refused at its field.
    const operations: RunOperations = {
      getOperation: async () => ({ operation: { title: "Add note", refreshes: [] } }),
      run: async ({ args }) =>
        /^\d+$/.test(String(args.order_id))
          ? { status: RUN_STATUS.done, message: "Note added.", errors: [], affected: 1, skipped: [], runId: "r1" }
          : { status: RUN_STATUS.invalid, message: "Nothing ran. Fix the fields marked.", errors: [{ field: "order_id", message: "Enter a number." }], affected: 0, skipped: [], runId: "r2" },
    };
    render(<AppView app={notes} catalog={acmeCatalog} renderers={acmeRenderers} location="/" onNavigate={() => {}} storage={null} operations={operations} />);
    const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();

    fireEvent.change(screen.getByLabelText("Order"), { target: { value: "1042" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Called back" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(live()).toBe("Note added."));
    // `then` cleared the note.
    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("");

    fireEvent.change(screen.getByLabelText("Order"), { target: { value: "abc" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Wrong order" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Nothing ran. Fix the fields marked.");
    const order = screen.getByLabelText("Order");
    expect(order.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(order.getAttribute("aria-describedby")!)!.textContent).toBe("Enter a number.");
    // Focus moves in the field's effect, after it is drawn marked, so it is waited for as the alert is.
    await waitFor(() => expect(document.activeElement).toBe(order));
    // The shell no longer says the earlier "Note added.", and the note was kept to be sent again.
    expect(live()).toBe("");
    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("Wrong order");
  });

  it("writes agent prompts from the team's catalog alone", () => {
    const prompt = catalogPrompt(acmeCatalog);
    for (const name of acmeCatalog.names) expect(prompt).toContain(`### ${name}`);
    // Rules about components this catalog does not have are left out.
    expect(prompt).not.toMatch(/DataGrid|`Form`|SQL|charts/);
    const app = appAgentPrompt(acmeCatalog, { example: ticketsApp });
    expect(app).toContain("`write_app`");
    expect(app).toContain('"component":"Jump"');
    expect(app).not.toMatch(/DataGrid|FilterBar/);
  });

  it("bundles with no module of @surfaces-ui/components, data, icons or spec", async () => {
    const here = import.meta.dirname;
    const result = await build({
      configFile: false,
      root: here,
      logLevel: "silent",
      define: { "process.env.NODE_ENV": '"production"' },
      build: { write: false, minify: true, lib: { entry: path.join(here, "main.tsx"), formats: ["es"], fileName: "app" }, rollupOptions: { output: { inlineDynamicImports: true } } },
    });
    const output = (Array.isArray(result) ? result : [result]).flatMap((r) => ("output" in r ? r.output : []));
    const chunks = output.filter((item) => item.type === "chunk");
    const modules = chunks.flatMap((chunk) => Object.keys(chunk.modules)).map((id) => id.replace(/\\/g, "/"));
    const ours = [...new Set(modules.map((id) => /\/packages\/([^/]+)\//.exec(id)?.[1]).filter(Boolean))].sort();
    // Exactly these packages of this repository are in the bundle.
    expect(ours).toEqual(["document", "runtime", "trace"]);
    expect(modules.filter((id) => /codemirror|echarts|apache-arrow|@surfaces-ui\/(components|data|icons|spec|proto)/.test(id))).toEqual([]);
    const bytes = chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0);
    // React and react-dom are most of it; components alone would add over a megabyte.
    expect(bytes).toBeLessThan(600_000);
  }, 120_000);
});
