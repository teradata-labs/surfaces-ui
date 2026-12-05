// @vitest-environment jsdom
import path from "node:path";
import { appAgentPrompt, catalogPrompt, validateApp } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App.js";
import { ticketsApp } from "./app.js";
import { acmeCatalog } from "./catalog.js";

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
