// @vitest-environment jsdom
import { agentEvent, scriptedAgent } from "@surfaces-ui/agent";
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { StepStatus } from "@surfaces-ui/proto";
import { A2UI_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyticsChat } from "./AnalyticsChat.js";
import { DataPanel } from "./DataPanel.js";
import { threadArtifacts } from "./artifacts.js";
import { domainRefs, domainsFromKeys } from "./domains.js";
import { memorySessions } from "./sessions.js";
import { emptyThread, reduceThread } from "./thread.js";

afterEach(cleanup);

const v = A2UI_VERSION;
const drawing = [
  agentEvent.step({ id: "q1", title: "Sum revenue by month", status: StepStatus.RUNNING, tool: "run_sql" }),
  agentEvent.step({ id: "q1", title: "Sum revenue by month", status: StepStatus.DONE, tool: "run_sql", detail: "SELECT month, sum(amount) FROM orders GROUP BY 1", durationMs: 12n }),
  agentEvent.step({ id: "r1", title: "Read the catalog", status: StepStatus.DONE, detail: "3 tables" }),
  agentEvent.surface({ version: v, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id } }),
  agentEvent.surface({
    version: v,
    updateComponents: {
      surfaceId: "main",
      components: [
        { id: "root", component: "Column", children: ["m"] },
        { id: "m", component: "Metric", label: "Revenue", value: "7.9M" },
      ],
    } as never,
  }),
  agentEvent.done("s", "Scripted test agent"),
];
const agent = () => scriptedAgent(() => drawing);
const send = (text: string) => {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
};

describe("threadArtifacts", () => {
  it("lists each drawn component and each query a step ran, with the question that led to it", () => {
    let thread = reduceThread(emptyThread, { type: "user", text: "Revenue by month" }, analyticsCatalog);
    thread = reduceThread(thread, { type: "begin" }, analyticsCatalog);
    for (const event of drawing) thread = reduceThread(thread, { type: "event", event }, analyticsCatalog);
    const made = threadArtifacts(thread);
    expect(made.map((a) => [a.kind, a.title, a.detail])).toEqual([
      ["query", "Sum revenue by month", "run_sql"],
      // No component carries a title, so it is named by what was asked; layout is left out of what it holds.
      ["component", "Revenue by month", "Metric"],
    ]);
    expect(made.every((a) => a.asked === "Revenue by month" && a.generatedBy === "Scripted test agent")).toBe(true);
    // A step that ran no query (it read the catalog) is not an artifact.
    expect(made.some((a) => a.title === "Read the catalog")).toBe(false);
    expect(thread.surfaces[made[1]!.surfaceId!]).toBeTruthy();
  });

  it("has nothing for a conversation of words alone", () => {
    const thread = reduceThread(emptyThread, { type: "user", text: "hello" }, analyticsCatalog);
    expect(threadArtifacts(thread)).toEqual([]);
  });
});

describe("AnalyticsChat with artifacts and a header", () => {
  it("counts what the conversation made in the header, and lists it in the Artifacts panel", async () => {
    render(
      <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
        <AnalyticsChat agent={agent()} sessions={memorySessions()} artifacts />
      </DataSourceProvider>,
    );
    expect(screen.getByRole("heading", { name: "New conversation" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Artifacts: 0 made in this conversation" })).toBeTruthy();
    send("Revenue by month");
    const count = await screen.findByRole("button", { name: "Artifacts: 2 made in this conversation" });
    // The conversation is named by what was asked once it is saved.
    expect(await screen.findByRole("heading", { name: "Revenue by month" })).toBeTruthy();

    fireEvent.click(count);
    const list = await screen.findByRole("region", { name: "Artifact list" });
    const query = within(list).getByRole("button", { name: /Sum revenue by month/ });
    expect(query.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(query);
    expect(query.getAttribute("aria-expanded")).toBe("true");
    expect(within(list).getByText(/Asked:/)).toBeTruthy();
    expect(list.textContent).toContain("sum(amount)");
    // "Show in conversation" brings the reply forward: it takes focus.
    fireEvent.click(within(list).getByRole("button", { name: "Show in conversation" }));
    expect(document.activeElement?.getAttribute("data-role")).toBe("assistant");

    // Only queries.
    fireEvent.click(within(list).getByRole("button", { name: "Queries 1" }));
    expect(within(list).queryByRole("button", { name: /^Revenue by month/ })).toBeNull();
  });

  it("offers recent conversations and a new one from the header, and renames the open one", async () => {
    const sessions = memorySessions();
    render(
      <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
        <AnalyticsChat agent={agent()} sessions={sessions} />
      </DataSourceProvider>,
    );
    send("First question");
    await screen.findByRole("heading", { name: "First question" });

    fireEvent.click(await screen.findByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("Conversation name"), { target: { value: "Monthly revenue" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(async () => expect((await sessions.list()).map((s) => s.title)).toEqual(["Monthly revenue"]));
    await screen.findByRole("heading", { name: "Monthly revenue" });

    fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByRole("heading", { name: "New conversation" })).toBeTruthy();
    // The menu in the header, not the rail's button of the same name.
    fireEvent.click(screen.getAllByRole("button", { name: "Conversations" }).find((b) => b.getAttribute("aria-haspopup") === "dialog")!);
    fireEvent.click(await screen.findByRole("radio", { name: /Monthly revenue/ }));
    expect(await screen.findByRole("heading", { name: "Monthly revenue" })).toBeTruthy();
  });

  it("has no header when asked for none", () => {
    render(
      <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
        <AnalyticsChat agent={agent()} sessions={memorySessions()} artifacts header={false} />
      </DataSourceProvider>,
    );
    expect(screen.queryByRole("heading", { name: "New conversation" })).toBeNull();
  });
});

describe("domains", () => {
  const tables = [
    { name: "stores", description: "Shops." },
    { name: "products" },
    { name: "orders", description: "Purchases.", references: ["stores"] },
    { name: "order_items", description: "What was in each order.", references: ["orders", "products"] },
    { name: "refunds", references: ["orders"] },
    { name: "calendar" },
  ];

  it("reads subject areas from foreign keys: each starts at a table nothing points at and takes all it reaches", () => {
    const domains = domainsFromKeys("retail", tables);
    expect(domains.map((d) => [d.title, d.tables.map((t) => t.table)])).toEqual([
      ["Order items", ["order_items", "orders", "stores", "products"]],
      ["Refunds", ["refunds", "orders", "stores"]],
      ["Other tables", ["calendar"]],
    ]);
    expect(domains[0]!.description).toBe("What was in each order.");
    expect(domainRefs(domains[1]!)).toEqual([
      { sourceId: "retail", kind: "table", table: "refunds" },
      { sourceId: "retail", kind: "table", table: "orders" },
      { sourceId: "retail", kind: "table", table: "stores" },
    ]);
  });

  it("shows domains first in the Data panel, and attaches a whole domain or one table", () => {
    const onAttach = vi.fn();
    render(
      <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
        <DataPanel sourceId="retail" domains={domainsFromKeys("retail", tables)} onAttach={onAttach} />
      </DataSourceProvider>,
    );
    expect(screen.getByRole("tab", { name: "Domains" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Add Refunds to message: 3 tables" }));
    expect(onAttach).toHaveBeenLastCalledWith([
      { sourceId: "retail", kind: "table", table: "refunds" },
      { sourceId: "retail", kind: "table", table: "orders" },
      { sourceId: "retail", kind: "table", table: "stores" },
    ]);
    expect(screen.getByRole("status").textContent).toBe("Added Refunds to the message.");

    fireEvent.click(screen.getByRole("button", { name: /^Order items/ }));
    fireEvent.click(within(screen.getByRole("list", { name: "Tables in Order items" })).getByRole("button", { name: "Add products to message" }));
    expect(onAttach).toHaveBeenLastCalledWith([{ sourceId: "retail", kind: "table", table: "products" }]);
  });
});
