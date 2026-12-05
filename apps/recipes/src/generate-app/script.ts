import Anthropic from "@anthropic-ai/sdk";
import { analyticsCatalog } from "@surfaces-ui/spec";

/** Server-sent events for one streamed message, as the Messages API sends them. */
export function sse(blocks: ({ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown })[], stopReason: string): string {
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
export function scripted(replies: string[]) {
  const sent: { system?: unknown; messages: { role: string; content: unknown }[] }[] = [];
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(replies.shift() ?? "", { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  return { client: new Anthropic({ apiKey: "test-key", fetch: fetch as typeof globalThis.fetch, maxRetries: 0, dangerouslyAllowBrowser: true /* jsdom, with a scripted transport */ }), sent };
}

export const customers = [
  { customer_id: "c1", name: "Ada", segment: "Retail", lifetime_value: 1200 },
  { customer_id: "c2", name: "Grace", segment: "Wholesale", lifetime_value: 5400 },
];
const page = (id: string, title: string, components: unknown[]) => ({ id, title, catalogId: analyticsCatalog.id, components });

/** What the model writes first: a link to a route that does not exist, and a filter on state it never declared. */
export const first = {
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
/**
 * What it sends after reading those problems: the route spelled right and the state declared, so the document itself
 * is sound. But the customer's page still totals `lifetime_val`, and the table's column is `lifetime_value`: only the
 * data can say so.
 */
export const second = structuredClone(first) as typeof first & { state?: unknown };
second.state = { filters: { type: "array", default: [], keep: "session" } };
(second.pages[0]!.page.components[0] as { action: { functionCall: { args: { to: string } } } }).action.functionCall.args.to = "/customers/[id]";
(second.pages[1]!.page.components[1] as { column: string }).column = "lifetime_val";

/** What it sends after being told the columns the query has. */
export const fixed = structuredClone(second);
(fixed.pages[1]!.page.components[1] as { column: string }).column = "lifetime_value";

/** The model's three replies, in order, and then its closing words. */
export const replies = () => [
  sse([{ type: "tool_use", id: "t1", name: "write_app", input: { app: first } }], "tool_use"),
  sse([{ type: "tool_use", id: "t2", name: "write_app", input: { app: second } }], "tool_use"),
  sse([{ type: "tool_use", id: "t3", name: "write_app", input: { app: fixed } }], "tool_use"),
  sse([{ type: "text", text: "A customer list that opens each customer's lifetime value." }], "end_turn"),
];

/** What `write_app` answered each time, read from what the model was sent next. */
export function toolAnswers(sent: { messages: { role: string; content: unknown }[] }[]): { text: string; refused: boolean }[] {
  return sent.slice(1).flatMap((request) => {
    const content = request.messages.at(-1)?.content;
    const results = Array.isArray(content) ? (content as { type?: string; content?: unknown; is_error?: boolean }[]).filter((part) => part.type === "tool_result") : [];
    return results.map((result) => {
      const inner = result.content;
      const text = typeof inner === "string" ? inner : Array.isArray(inner) ? (inner as { text?: string }[]).map((part) => part.text ?? "").join("") : "";
      // A refusal arrives as `{ "error": "…" }`; the words are what matter here.
      let words = text;
      try {
        const read = JSON.parse(text) as { error?: unknown };
        if (typeof read.error === "string") words = read.error;
      } catch {
        // Not JSON: the text as it is.
      }
      return { text: words, refused: result.is_error === true };
    });
  });
}
