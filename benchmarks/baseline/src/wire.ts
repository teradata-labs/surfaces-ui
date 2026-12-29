import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** One request the CLI made to the (stand-in) API: the path and the JSON body. Headers are never kept: they hold the sign-in. */
export interface Captured {
  url: string;
  body: unknown;
  /** The `anthropic-beta` header, the one header worth comparing (the others hold the sign-in or change on every call). */
  beta?: string;
}

/** A reply that calls a tool: the model's turn ends with a `tool_use`, and the CLI answers with the tool's result in the next request. */
export interface WireToolUse {
  text?: string;
  toolUse: { id: string; name: string; input: unknown };
}

export interface WireServer {
  url: string;
  requests: Captured[];
  /** Only the calls to the messages endpoint. */
  messages(): { model: string; system: { type: string; text: string }[]; messages: { role: string; content: unknown }[]; tools: unknown[]; body: Record<string, unknown>; beta?: string }[];
  close(): Promise<void>;
}

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/**
 * A stand-in for the Anthropic API that answers every message with `reply(n, body)` as a stream and records what it was
 * sent. Point `ANTHROPIC_BASE_URL` at it and `claude -p` shows, with no model call and no plan usage, exactly what it
 * would send: the system prompt, every message, every reminder the CLI adds, the tools.
 */
export async function wireServer(reply: (n: number, body: Record<string, unknown>) => string | WireToolUse = () => "ready"): Promise<WireServer> {
  const requests: Captured[] = [];
  let n = 0;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      let body: unknown = Buffer.concat(chunks).toString().slice(0, 200);
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        // not JSON (a ping): kept as a short string
      }
      requests.push({ url: req.url ?? "", body, ...(typeof req.headers["anthropic-beta"] === "string" ? { beta: req.headers["anthropic-beta"] } : {}) });
      if (!(req.url ?? "").startsWith("/v1/messages") || typeof body !== "object" || body === null) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      n++;
      const answer = reply(n, body as Record<string, unknown>);
      const text = typeof answer === "string" ? answer : (answer.text ?? "");
      const tool = typeof answer === "string" ? undefined : answer.toolUse;
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(sse("message_start", { type: "message_start", message: { id: `msg_${n}`, type: "message", role: "assistant", model: (body as { model?: string }).model ?? "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }));
      let index = 0;
      if (text !== "" || !tool) {
        res.write(sse("content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }));
        res.write(sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text } }));
        res.write(sse("content_block_stop", { type: "content_block_stop", index }));
        index++;
      }
      if (tool) {
        res.write(sse("content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: tool.id, name: tool.name, input: {} } }));
        res.write(sse("content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(tool.input) } }));
        res.write(sse("content_block_stop", { type: "content_block_stop", index }));
      }
      res.write(sse("message_delta", { type: "message_delta", delta: { stop_reason: tool ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }));
      res.end(sse("message_stop", { type: "message_stop" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    messages: () =>
      requests
        .filter((r) => r.url.startsWith("/v1/messages") && typeof r.body === "object" && r.body !== null)
        .map((r) => {
          const b = r.body as Record<string, unknown>;
          return { model: String(b.model ?? ""), system: (b.system as { type: string; text: string }[]) ?? [], messages: (b.messages as { role: string; content: unknown }[]) ?? [], tools: (b.tools as unknown[]) ?? [], body: b, ...(r.beta ? { beta: r.beta } : {}) };
        }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const textOf = (content: unknown): string => (typeof content === "string" ? content : Array.isArray(content) ? content.map((p: { text?: string }) => p.text ?? "").join("\n") : "");

/** Everything the model is shown on one request, in order, as labelled text blocks (system blocks, then each message's blocks). */
export function shown(request: ReturnType<WireServer["messages"]>[number]): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = request.system.map((s, i) => ({ where: `system[${i}]`, text: s.text }));
  request.messages.forEach((m, i) => {
    if (Array.isArray(m.content)) m.content.forEach((p: { text?: string }, j) => out.push({ where: `${m.role}[${i}].${j}`, text: p.text ?? "" }));
    else out.push({ where: `${m.role}[${i}]`, text: textOf(m.content) });
  });
  return out;
}
