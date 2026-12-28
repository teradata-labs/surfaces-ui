import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type AppDocument, type PageDocument, A2UI_VERSION, appAgentPrompt, childList, defineCatalog, dynamicString, pageSurface, upgradePage, validateApp, validateAppData, validatePage } from "./index.js";
import { componentRuns, recordIssues } from "./record.js";

// A team's own catalog: its own record editor, which saves through an operation as `runs` says.
const catalog = defineCatalog({
  id: "urn:test:records:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Editor: {
      description: "Edits one record.",
      props: { sourceId: z.string().optional(), sql: z.string().optional(), keyColumn: z.string().optional(), store: z.looseObject({ operation: z.unknown() }) },
      query: { columns: ["keyColumn"] },
      runs: ["store"],
      example: { id: "e", component: "Editor", store: { operation: "save" } },
    },
  },
});

const record = { sourceId: "desk", sql: "SELECT * FROM tickets", key: { column: "id", value: { "@path": "/@route/id" } } };
const page = (more: Partial<PageDocument> = {}, components?: PageDocument["components"]): PageDocument => ({
  id: "ticket",
  title: "Ticket",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  components: components ?? [
    { id: "root", component: "Stack", children: ["subject", "editor"] },
    { id: "subject", component: "Words", text: { "@path": "/@record/page/subject" } },
    { id: "editor", component: "Editor", sourceId: "desk", sql: "SELECT * FROM tickets", keyColumn: "id", store: { operation: "save", then: { "@call": "navigate", args: { to: "/" } } } },
  ],
  record,
  ...more,
});
const app = (ticket: PageDocument, more: Partial<AppDocument> = {}): AppDocument => ({
  id: "desk",
  title: "Desk",
  catalogId: catalog.id,
  operations: ["save"],
  pages: [
    { route: "/", page: { id: "home", title: "Home", catalogId: catalog.id, a2ui: A2UI_VERSION, components: [{ id: "root", component: "Words", text: "Home" }] } },
    { route: "/tickets/[id]", page: ticket },
  ],
  ...more,
});
const said = (issues: { path: string; message: string }[]) => issues.map((issue) => `${issue.path} ${issue.message}`);

describe("a page's record", () => {
  it("is part of the document and never part of the surface's data", () => {
    expect(validatePage(page(), catalog)).toEqual([]);
    expect(upgradePage({ ...page(), a2ui: undefined }).record).toEqual(record);
    const surface = pageSurface(page({ data: { note: "x" } }));
    expect(surface.data).toEqual({ note: "x" });
    expect(JSON.stringify(surface)).not.toContain("@record/page/subject\":{");
    expect("record" in surface).toBe(false);
  });

  it("is refused when it is not a source, one read-only query written out, and a key", () => {
    expect(said(recordIssues(page({ record: { ...record, sql: "UPDATE tickets SET status = 'closed'" } })))).toEqual(["/record/sql `sql` is one read-only SELECT (or WITH). A record is changed by running an operation, never by SQL."]);
    expect(said(recordIssues(page({ record: { sourceId: "", sql: "WITH t AS (SELECT 1) SELECT * FROM t", key: { column: "", value: true, op: "eq" } } as never }))).map((line) => line.split(" ")[0])).toEqual(["/record/sourceId", "/record/key/op", "/record/key/column", "/record/key/value"]);
    expect(recordIssues(page({ record: [] as never }))[0]!.path).toBe("/record");
  });

  it("reports data that holds @record, a write to it, and a binding to a record the page does not read", () => {
    const { record: _none, ...bare } = page();
    expect(said(validatePage(bare, catalog))).toEqual(["/subject/text This page reads no record: give the page `record: { sourceId, sql, key }` to have one at `/@record/page`."]);
    expect(validatePage(page({ data: { "@record": {} } }), catalog)[0]!.path).toBe("/data");
    const template = page({}, [{ id: "editor", component: "Editor", store: { operation: "save" } }, { id: "root", component: "Words", text: { "@call": "formatString", args: { value: "${/@record/editor/subject} and ${/@record/elsewhere/x}" } } }]);
    expect(said(validatePage(template, catalog))).toEqual(["/root/text `/@record/elsewhere` is no record of this page. A page's own is `/@record/page`; a component that reads one lays it at `/@record/<its id>`."]);
  });
});

describe("an operation a component runs itself", () => {
  it("is found through the catalog's `runs`, whatever the component is called", () => {
    expect(componentRuns(page(), catalog)).toEqual([{ operation: "save", then: { "@call": "navigate", args: { to: "/" } }, at: "/editor/store" }]);
  });

  it("is checked by validateApp as a run is", () => {
    expect(validateApp(app(page()), catalog)).toEqual([]);
    expect(said(validateApp(app(page(), { operations: [] }), catalog))).toEqual(['/pages/1/page/editor/store/operation "save" is not in the app\'s `operations`. Use one that is listed; never invent an operation.']);
    const bound = page();
    bound.components[2] = { ...bound.components[2]!, store: { operation: { "@path": "/op" }, then: { "@call": "openUrl", args: { url: "https://example.com" } } } };
    expect(said(validateApp(app(bound, { operations: [] }), catalog))).toEqual([
      "/pages/1/page/editor/store/operation `operation` is the operation's id written out, never a binding, so it can be checked before the page is drawn.",
      "/pages/1/page/editor/store/then `then` is one `navigate` or `setValue` call, run once the operation is done.",
    ]);
    // A navigate inside `then` is checked like any other.
    const lost = page();
    lost.components[2] = { ...lost.components[2]!, store: { operation: "save", then: { "@call": "navigate", args: { to: "/nowhere" } } } };
    expect(validateApp(app(lost), catalog)[0]!.message).toMatch(/"\/nowhere" is not a route of this app/);
  });
});

describe("a record against the data", () => {
  const dataSource = (columns: string[]) => ({
    listSources: async () => ({ sources: [{ id: "desk" }] }),
    execute: async function* () {
      yield { part: { case: "header", value: { columns: columns.map((name) => ({ name })) } } };
    },
  });

  it("checks the key's column and every column the page binds to, with one query for the page and its editor", async () => {
    const good = await validateAppData(app(page()), catalog, dataSource(["id", "subject"]));
    expect(good.problems).toEqual([]);
    expect(good.queries).toBe(1);
    const report = await validateAppData(app(page()), catalog, dataSource(["ticket_id", "Subject"]));
    expect(said(report.problems)).toEqual([
      '/pages/1/page/record/key/column "id" is not a column of this component\'s query. Columns: ticket_id, Subject.',
      '/pages/1/page/subject/text "subject" is not a column of this component\'s query. Did you mean "Subject"? Columns: ticket_id, Subject.',
      '/pages/1/page/editor/keyColumn "id" is not a column of this component\'s query. Columns: ticket_id, Subject.',
    ]);
    const elsewhere = await validateAppData(app(page({ record: { ...record, sourceId: "lake" } })), catalog, dataSource(["id", "subject"]));
    expect(said(elsewhere.problems)).toEqual(['/pages/1/page/record/sourceId "lake" is not a source. Sources: desk.']);
  });
});

describe("the app prompt", () => {
  it("says nothing about records to a catalog with no record form", () => {
    expect(appAgentPrompt(catalog)).not.toContain("@record");
  });
});
