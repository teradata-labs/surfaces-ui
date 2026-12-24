// @vitest-environment jsdom
import { analyticsCatalog } from "@surfaces-ui/spec";
import type { PageDocument } from "@surfaces-ui/spec";
import { memoryOperations } from "@surfaces-ui/data";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { mountApp, mountPage } from "./index.js";

const page = (components: Record<string, unknown>[], data: unknown = {}): PageDocument => ({
  id: "bills",
  title: "Bills",
  catalogId: analyticsCatalog.id,
  components: components as PageDocument["components"],
  data,
});

let mounted: { unmount(): void } | undefined;
afterEach(() => {
  act(() => mounted?.unmount());
  mounted = undefined;
  document.body.innerHTML = "";
});

function host(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

describe("mountPage", () => {
  it("says so in place of a component that reads from a backend of its own, and still draws a lineage it is handed", async () => {
    const example = (name: string) => ({ ...(analyticsCatalog.components[name]!.example as Record<string, unknown>), id: name });
    const names = ["AlertList", "AlertEditor", "ColumnLineageView", "ColumnLineage"];
    act(() => {
      mounted = mountPage(host(), page([{ id: "root", component: "Column", children: names }, ...names.map(example)]));
    });
    const notes = screen.getAllByRole("note").map((note) => note.textContent);
    expect(notes).toEqual([
      "AlertList is not in the plain page script, which has nowhere to read alerts from. It is drawn in a React app, inside AlertsProvider.",
      "AlertEditor is not in the plain page script, which has nowhere to read alerts from. It is drawn in a React app, inside AlertsProvider.",
      "ColumnLineageView is not in the plain page script, which has nowhere to read lineage from. It is drawn in a React app, inside LineageProvider.",
    ]);
    expect(document.querySelector(".sf-col-lineage")).not.toBeNull();
  });

  it("draws a page, and a grid over the page's own rows", async () => {
    const bills = [
      { name: "Power", due: "2026-01-05", amount: 80 },
      { name: "Water", due: "2026-01-20", amount: 30 },
    ];
    act(() => {
      mounted = mountPage(
        host(),
        page(
          [
            { id: "root", component: "Column", children: ["title", "grid"] },
            { id: "title", component: "Text", text: { "@path": "/title" }, variant: "h1" },
            { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM bills", height: 300 },
          ],
          { title: "Monthly bills", tables: { bills } },
        ),
        { theme: "Berry", mode: "light", labels: { "grid.rows": "{count} bills" } },
      );
    });
    expect(screen.getByText("Monthly bills")).toBeTruthy();
    expect(await screen.findByText("2 bills")).toBeTruthy();
  });

  it("redraws in place with update", () => {
    let page1!: ReturnType<typeof mountPage>;
    act(() => {
      page1 = mountPage(host(), page([{ id: "root", component: "Text", text: "Before" }]));
    });
    mounted = page1;
    act(() => page1.update(page([{ id: "root", component: "Text", text: "After" }])));
    expect(screen.queryByText("Before")).toBeNull();
    expect(screen.getByText("After")).toBeTruthy();
  });

  it("says when a theme name or a locale is wrong, before drawing", () => {
    expect(() => mountPage(host(), page([]), { theme: "Neon" })).toThrow('There is no theme called "Neon".');
    expect(() => mountPage(host(), page([]), { locale: "not a locale" })).toThrow('"not a locale" is not a locale');
  });

  it("takes a phone's locale, with an underscore", () => {
    act(() => {
      mounted = mountPage(host(), page([{ id: "root", component: "Text", text: "Hallo" }]), { locale: "de_DE" });
    });
    expect(screen.getByText("Hallo")).toBeTruthy();
  });
});

describe("mountPage and font files", () => {
  const faces = () => Array.from(document.head.querySelectorAll("style[data-sf-font]")).map((el) => el.getAttribute("data-sf-font"));
  const themed = { ...page([{ id: "root", component: "Text", text: "Hi" }]), theme: { typeface: "Newsreader" } } as PageDocument;
  afterEach(() => document.head.querySelectorAll("style[data-sf-font]").forEach((el) => el.remove()));

  it("loads the typeface a page's theme names from the CDN, since this script comes from there too", () => {
    act(() => {
      mounted = mountPage(host(), themed);
    });
    expect(faces()).toEqual(["Newsreader|cdn"]);
    expect(document.head.innerHTML).toContain("https://cdn.jsdelivr.net/npm/@fontsource-variable/newsreader@");
  });

  it("loads nothing when told not to, and the page still draws", () => {
    act(() => {
      mounted = mountPage(host(), themed, { fonts: false });
    });
    expect(faces()).toEqual([]);
    expect(screen.getByText("Hi")).toBeTruthy();
  });

  it("takes the files from the host's own address", () => {
    act(() => {
      mounted = mountPage(host(), themed, { fonts: { base: "/vendor/fonts" } });
    });
    expect(document.head.innerHTML).toContain('url("/vendor/fonts/newsreader-latin-wght-normal.woff2")');
  });
});

describe("mountApp", () => {
  const app = {
    id: "shop",
    title: "Shop",
    catalogId: analyticsCatalog.id,
    nav: [
      { label: "Home", to: "/" },
      { label: "About", to: "/about" },
    ],
    pages: [
      { route: "/", page: { id: "home", title: "Home", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Text", text: "Welcome" }] } },
      { route: "/about", page: { id: "about", title: "About", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Link", text: "Home again", url: "/" }] } },
    ],
  };

  it("runs an app on the address's hash, and follows its links", async () => {
    window.location.hash = "";
    await act(async () => {
      mounted = mountApp(host(), app);
    });
    expect(screen.getByText("Welcome")).toBeTruthy();
    expect(document.title).toBe("Home · Shop");
    await act(async () => screen.getByRole("button", { name: "About" }).click());
    await act(async () => window.dispatchEvent(new HashChangeEvent("hashchange")));
    expect(window.location.hash).toBe("#/about");
    const link = screen.getByRole("link", { name: "Home again" });
    expect(link.getAttribute("href")).toBe("#/");
  });

  it("refuses an app with a broken route, naming the problem", () => {
    const broken = { ...app, nav: [{ label: "Gone", to: "/gone" }] };
    expect(() => mountApp(host(), broken)).toThrow(/\/nav\/0\/to: "\/gone" is not a route of this app/);
  });
});

describe("mountApp with operations", () => {
  const catalogId = analyticsCatalog.id;
  const press = (id: string, label: string, args: Record<string, unknown>) => [
    { id, component: "Button", child: `${id}-label`, action: { functionCall: { "@call": "run", args } } },
    { id: `${id}-label`, component: "Text", text: label },
  ];
  const app = {
    id: "notes",
    title: "Notes",
    catalogId,
    operations: ["add-note", "clear-notes", "start-over"],
    pages: [
      {
        route: "/",
        page: {
          id: "home",
          title: "Home",
          catalogId,
          components: [
            { id: "root", component: "Column", children: ["add", "clear", "over"] },
            ...press("add", "Add a note", { operation: "add-note", args: { text: "Rang twice" } }),
            ...press("clear", "Clear notes", { operation: "clear-notes" }),
            ...press("over", "Start over", { operation: "start-over", then: { "@call": "navigate", args: { to: "/done" } } }),
          ],
        },
      },
      { route: "/done", page: { id: "done", title: "Done", catalogId, components: [{ id: "root", component: "Text", text: "All done" }] } },
    ],
  };
  const backend = () => {
    const notes: string[] = [];
    const operations = memoryOperations({
      operations: [
        { id: "add-note", effect: "create", args: [{ name: "text", label: "Text", type: "text", required: true }], run: (args) => (notes.push(String(args.text)), { affected: 1, message: "Note added." }) },
        { id: "clear-notes", title: "Clear notes", effect: "delete", args: [], run: () => ((notes.length = 0), { message: "Notes cleared." }) },
        { id: "start-over", effect: "update", args: [], run: () => ({ message: "Started over." }) },
      ],
    });
    return { notes, operations };
  };
  const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();

  it("runs a low risk operation, a high risk one after approval, and one that moves on, with no onAction handler", async () => {
    window.location.hash = "";
    const { notes, operations } = backend();
    const { operations: operationDefinitions } = await operations.listOperations({});
    await act(async () => {
      mounted = mountApp(host(), app, { operations, operationDefinitions });
    });
    // Low risk: runs on the press.
    await act(async () => screen.getByRole("button", { name: "Add a note" }).click());
    await waitFor(() => expect(live()).toBe("Note added."));
    expect(notes).toEqual(["Rang twice"]);
    // High risk: the server asks, the page shows what would run, and it runs only on a yes.
    await act(async () => screen.getByRole("button", { name: "Clear notes" }).click());
    const dialog = await screen.findByRole("dialog", { name: "Clear notes?" });
    expect(notes).toEqual(["Rang twice"]);
    await act(async () => within(dialog).getByRole("button", { name: "Clear notes" }).click());
    await waitFor(() => expect(live()).toBe("Notes cleared."));
    expect(notes).toEqual([]);
    // then: navigate.
    await act(async () => screen.getByRole("button", { name: "Start over" }).click());
    await waitFor(() => expect(window.location.hash).toBe("#/done"));
    expect(operations.runs().map((run) => run.operationId)).toEqual(["start-over", "clear-notes", "clear-notes", "add-note"]);
  });

  it("refuses an app that runs an operation the backend does not have, before drawing anything", async () => {
    const { operations } = backend();
    const { operations: operationDefinitions } = await operations.listOperations({});
    const wrong = { ...app, operations: [...app.operations, "drop-everything"] };
    expect(() => mountApp(host(), wrong, { operations, operationDefinitions })).toThrow(/\/operations\/3: The server has no operation "drop-everything"\. It has: add-note, clear-notes, start-over\./);
    expect(() => mountApp(host(), wrong, { operations })).toThrow(/No page runs "drop-everything"/);
  });
});
