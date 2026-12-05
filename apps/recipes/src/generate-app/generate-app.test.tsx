// @vitest-environment jsdom
import Anthropic from "@anthropic-ai/sdk";
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { AppView, analyticsRenderers } from "@surfaces-ui/spec/react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { appAgent } from "./agent.js";

afterEach(cleanup);

/** Server-sent events for one streamed message, as the Messages API sends them. */
function sse(blocks: ({ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown })[], stopReason: string): string {
  const events: [string, unknown][] = [
    ["message_start", { type: "message_start", message: { id: "msg", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, usage: { input_tokens: 100, output_tokens: 0 } } }],
  ];
  blocks.forEach((block, index) => {
    if (block.type === "text") {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }]);
      events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } }]);
    } else {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: block.id, name: block.name, input: {} } }]);
      events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } }]);
    }
    events.push(["content_block_stop", { type: "content_block_stop", index }]);
  });
  events.push(["message_delta", { type: "message_delta", delta: { stop_reason: stopReason }, usage: { output_tokens: 20 } }]);
  events.push(["message_stop", { type: "message_stop" }]);
  return events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join("");
}

/** An Anthropic client whose transport answers each request with the next scripted stream, recording what was sent. */
function scripted(replies: string[]) {
  const sent: { system?: unknown; messages: { role: string; content: unknown }[] }[] = [];
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(replies.shift() ?? "", { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  return { client: new Anthropic({ apiKey: "test-key", fetch: fetch as typeof globalThis.fetch, maxRetries: 0, dangerouslyAllowBrowser: true /* jsdom, with a scripted transport */ }), sent };
}

const customers = [
  { customer_id: "c1", name: "Ada", segment: "Retail", lifetime_value: 1200 },
  { customer_id: "c2", name: "Grace", segment: "Wholesale", lifetime_value: 5400 },
];
const dataSource = memoryDataSource({ tables: { customers } });
const page = (id: string, title: string, components: unknown[]) => ({ id, title, catalogId: analyticsCatalog.id, components });

/** What the model writes first: a link to a route that does not exist, and a filter on state it never declared. */
const first = {
  id: "crm",
  title: "Customers",
  catalogId: analyticsCatalog.id,
  nav: [{ label: "Customers", to: "/" }],
  pages: [
    {
      route: "/",
      page: page("list", "Customers", [
        {
          id: "root",
          component: "DataGrid",
          sourceId: "memory",
          sql: "SELECT * FROM customers",
          label: "Customers",
          height: 300,
          filters: { "@path": "/app/filters" },
          rowKey: "customer_id",
          action: { functionCall: { "@call": "navigate", args: { to: "/customer/[id]", values: { id: { "@path": "/@event/key" } } } } },
        },
      ]),
    },
    {
      route: "/customers/[id]",
      page: page("one", "Customer", [
        { id: "root", component: "Column", children: ["value", "back"] },
        { id: "value", component: "Metric", sourceId: "memory", sql: "SELECT * FROM customers", column: "lifetime_value", aggregate: "sum", label: "Lifetime value", filters: [{ column: "customer_id", op: "eq", values: [{ "@path": "/@route/id" }] }] },
        { id: "back", component: "Link", text: "All customers", url: "/" },
      ]),
    },
  ],
};
/** What it sends after reading the problems: the route spelled right and the state declared. */
const fixed = structuredClone(first) as typeof first & { state?: unknown };
fixed.state = { filters: { type: "array", default: [], keep: "session" } };
(fixed.pages[0]!.page.components[0] as { action: { functionCall: { args: { to: string } } } }).action.functionCall.args.to = "/customers/[id]";

describe("generate a whole app with Claude", () => {
  it("returns every problem to Claude, keeps only the fixed app, and the app it keeps runs", async () => {
    const { client, sent } = scripted([
      sse([{ type: "tool_use", id: "t1", name: "write_app", input: { app: first } }], "tool_use"),
      sse([{ type: "tool_use", id: "t2", name: "write_app", input: { app: fixed } }], "tool_use"),
      sse([{ type: "text", text: "A customer list that opens each customer's lifetime value." }], "end_turn"),
    ]);
    const kept: AppDocument[] = [];
    const agent = appAgent(dataSource, (app) => void kept.push(app), client);
    for await (const _ of agent.send({ input: { case: "text", value: "Build me a small CRM over customers" } })) void _;

    // The system prompt is the app prompt; Claude was sent its first app's problems as the tool's error.
    expect(JSON.stringify(sent[0]!.system)).toContain("write_app");
    const answer = JSON.stringify(sent[1]!.messages.at(-1)!.content);
    expect(answer).toContain("/customer/[id]");
    expect(answer).toContain("is not a route of this app");
    expect(answer).toContain("/app/filters is not declared in the app's state.");
    expect(kept).toHaveLength(1);

    // The kept app runs: the list opens a customer, whose page shows that customer's value.
    function Host() {
      const [location, setLocation] = useState("/");
      return (
        <ThemeProvider storage={null}>
          <DataSourceProvider dataSource={dataSource}>
            <AppView app={kept[0]!} catalog={analyticsCatalog} renderers={analyticsRenderers} location={location} onNavigate={setLocation} storage={null} />
          </DataSourceProvider>
        </ThemeProvider>
      );
    }
    render(<Host />);
    fireEvent.click(await screen.findByText("Grace"));
    await waitFor(() => expect(screen.getByText("5,400")).toBeTruthy());
    fireEvent.click(screen.getByRole("link", { name: "All customers" }));
    expect(await screen.findByText("Ada")).toBeTruthy();
  });
});
