#!/usr/bin/env node
// A stdio MCP server with no dependencies: one tool, story_event, that posts a moment of an agent's work to Diorama's
// live feed, where it plays as a scene. For any harness that speaks MCP (Claude Code, Claude Desktop, other agents),
// so an agent with no tracing of its own can narrate itself. It sends only what the agent passes to the tool, cut to
// short lengths, to DIORAMA_URL on this computer (http://127.0.0.1:5230 unless set).
import { createInterface } from "node:readline";

const url = (process.env.DIORAMA_URL || "http://127.0.0.1:5230").replace(/\/+$/, "");
const session = `mcp-${Date.now().toString(36)}`;
const KINDS = ["ask", "visit", "handoff", "reply", "approval", "problem", "note"];
const STATUSES = ["ok", "running", "warning", "error"];

const TOOLS = [
  {
    name: "story_event",
    title: "Tell Diorama what just happened",
    description:
      "Posts one moment of your work to Diorama, which plays it as a short animated scene for the person watching. Call it when something happens that a person would want to see: you start a task (ask), use a service or tool (visit), hand work to another agent (handoff), need the person's yes (approval), hit a problem (problem), or finish (reply). Keep text to one plain sentence. Never put file contents, secrets, personal data or tool results in it.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: KINDS, description: "What kind of moment it is." },
        actor: { type: "string", description: "Who acts: your name or role, e.g. Planner." },
        other: { type: "string", description: "Who or what it is with: another agent, a service such as Warehouse or Calendar, or you for the person." },
        text: { type: "string", description: "What happened, in one sentence." },
        status: { type: "string", enum: STATUSES, description: "ok unless it failed (error), was stopped (warning) or is still going (running)." },
        durationMs: { type: "number", description: "How long it took, when known." },
      },
      required: ["kind", "actor", "text"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "story_link",
    title: "Where to watch",
    description: "Returns the address where the person can watch the story Diorama makes of the events posted.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
];

const clip = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

async function call(name, args = {}) {
  if (name === "story_link") return text(`Watch at ${url}/?mode=agents&source=feed`);
  if (name !== "story_event") throw new Error(`No tool called ${name}.`);
  const beat = {
    session,
    kind: KINDS.includes(args.kind) ? args.kind : "note",
    actor: clip(args.actor, 40) || "Agent",
    other: clip(args.other, 40),
    text: clip(args.text, 200),
    status: STATUSES.includes(args.status) ? args.status : "ok",
    ...(Number.isFinite(args.durationMs) ? { durationMs: Math.max(0, Math.round(args.durationMs)) } : {}),
  };
  try {
    const r = await fetch(`${url}/api/diorama/feed?format=beat&source=mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(beat),
      signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) return text(`Diorama did not take it (${r.status}). Carry on with your work.`, true);
    return text(`Shown in Diorama: ${beat.actor} ${beat.kind}${beat.other ? ` (${beat.other})` : ""}.`);
  } catch {
    return text(`Diorama is not running at ${url}; nothing was shown. Carry on with your work.`, true);
  }
}

const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

let queue = Promise.resolve();
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

createInterface({ input: process.stdin }).on("line", async (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  const { id, method, params } = message;
  if (id === undefined) return; // A notification: nothing to answer.
  try {
    if (method === "initialize")
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "diorama-stream", version: "0.1.0" },
          instructions: "Use story_event to show the person what you are doing as it happens, one moment at a time.",
        },
      });
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      // One post at a time, so moments reach the story in the order the agent told them.
      const result = (queue = queue.catch(() => undefined).then(() => call(params?.name, params?.arguments)));
      return send({ jsonrpc: "2.0", id, result: await result });
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `No method ${method}` } });
  } catch (e) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: e.message } });
  }
});
