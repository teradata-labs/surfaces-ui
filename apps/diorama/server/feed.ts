import type { IncomingMessage, ServerResponse } from "node:http";
import { gunzipSync } from "node:zlib";

/**
 * Diorama's live feed, for the Vite dev server (`desktop/feed.go` is the same in Go for the desktop app; keep the two
 * in step). Any harness posts what its agents do; the page follows the feed and plays it as a story.
 *
 *   POST /v1/traces                  OTLP/HTTP traces, protobuf or JSON (Loom, or any OpenTelemetry exporter)
 *   POST /api/diorama/feed           JSON: a Claude Code hook payload, trace events, or a `FeedBeat`
 *                                    (`?format=hook|events|beat` when it cannot be told apart; `&source=` names who sent it)
 *   GET  /api/diorama/feed/stream    server-sent events, one `FeedMessage` (proto3 JSON) each: what is kept, then live
 *                                    (`?after=<seq>` skips what a page already has)
 *   DELETE /api/diorama/feed         forget what is kept
 *
 * It only relays: it never reads a span or a beat, and the page decides what each means. What it keeps is bounded, and
 * a hook payload loses its tool input, tool output and transcript path before it is kept, so the feed never holds file
 * contents or what a tool was given.
 */
export interface FeedMessageJson {
  seq: string;
  receivedAtMs: string;
  format: Format;
  json?: string;
  protobuf?: string;
  source?: string;
}
type Format = "FEED_FORMAT_OTLP_PROTOBUF" | "FEED_FORMAT_OTLP_JSON" | "FEED_FORMAT_HOOK" | "FEED_FORMAT_TRACE_EVENTS" | "FEED_FORMAT_BEAT";

const KEEP = 2000;
const MAX_BODY = 8 * 1024 * 1024;
/** Keys a hook payload loses before it is kept: what a tool was given, what it returned, where the transcript is. */
export const HOOK_DROPPED = ["tool_input", "tool_response", "transcript_path", "agent_transcript_path", "cwd"];
const TEXT_KEPT = 300;

export class FeedRelay {
  private kept: FeedMessageJson[] = [];
  private seq = 0;
  private readonly listeners = new Set<(m: FeedMessageJson) => void>();

  /** Connect-style middleware: handles the feed's routes and passes anything else on. */
  handle = (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/v1/traces" && req.method === "POST") return void this.otlp(req, res);
    if (url.pathname === "/api/diorama/feed/stream" && req.method === "GET") return this.stream(req, res, Number(url.searchParams.get("after") ?? 0));
    if (url.pathname === "/api/diorama/feed") {
      if (req.method === "POST") return void this.post(req, res, url);
      if (req.method === "DELETE") {
        this.kept = [];
        res.statusCode = 204;
        return void res.end();
      }
    }
    next();
  };

  add(format: Format, body: { json?: string; protobuf?: Buffer }, source = ""): FeedMessageJson {
    const message: FeedMessageJson = {
      seq: String(++this.seq),
      receivedAtMs: String(Date.now()),
      format,
      ...(body.json !== undefined ? { json: body.json } : {}),
      ...(body.protobuf ? { protobuf: body.protobuf.toString("base64") } : {}),
      ...(source ? { source: source.slice(0, 40) } : {}),
    };
    this.kept.push(message);
    if (this.kept.length > KEEP) this.kept.splice(0, this.kept.length - KEEP);
    for (const l of this.listeners) l(message);
    return message;
  }

  private async otlp(req: IncomingMessage, res: ServerResponse) {
    const type = String(req.headers["content-type"] ?? "");
    const raw = await read(req).catch(() => undefined);
    if (!raw) return refuse(res, 413, "too large");
    let body = raw;
    if (/gzip/i.test(String(req.headers["content-encoding"] ?? ""))) {
      try {
        body = gunzipSync(raw, { maxOutputLength: MAX_BODY });
      } catch {
        return refuse(res, 400, "bad gzip");
      }
    }
    if (/json/i.test(type)) {
      if (!isJson(body.toString("utf8"))) return refuse(res, 400, "not JSON");
      this.add("FEED_FORMAT_OTLP_JSON", { json: body.toString("utf8") }, sourceOf(req));
      res.setHeader("content-type", "application/json");
      return void res.end("{}");
    }
    if (!/protobuf/i.test(type)) return refuse(res, 415, "OTLP as application/x-protobuf or application/json");
    this.add("FEED_FORMAT_OTLP_PROTOBUF", { protobuf: body }, sourceOf(req));
    // An empty ExportTraceServiceResponse.
    res.setHeader("content-type", "application/x-protobuf");
    res.end();
  }

  private async post(req: IncomingMessage, res: ServerResponse, url: URL) {
    // JSON only: a web page cannot send it here without asking first, and nothing here says yes to another site.
    if (!/json/i.test(String(req.headers["content-type"] ?? ""))) return refuse(res, 415, "send JSON");
    const body = await read(req).catch(() => undefined);
    if (!body) return refuse(res, 413, "too large");
    let value: unknown;
    try {
      value = JSON.parse(body.toString("utf8"));
    } catch {
      return refuse(res, 400, "not JSON");
    }
    const format = formatOf(url.searchParams.get("format"), value);
    const json = format === "FEED_FORMAT_HOOK" ? JSON.stringify(trimHook(value)) : JSON.stringify(value);
    const m = this.add(format, { json }, url.searchParams.get("source") ?? sourceOf(req));
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ seq: m.seq }));
  }

  private stream(req: IncomingMessage, res: ServerResponse, after: number) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" });
    const send = (m: FeedMessageJson) => res.write(`id: ${m.seq}\ndata: ${JSON.stringify(m)}\n\n`);
    for (const m of this.kept) if (Number(m.seq) > after) send(m);
    this.listeners.add(send);
    // A comment now and then keeps proxies and web views from closing a quiet stream.
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.on("close", () => {
      clearInterval(ping);
      this.listeners.delete(send);
    });
  }
}

/** A hook payload without what a tool was given or returned, with long text cut. */
export function trimHook(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (HOOK_DROPPED.includes(k)) continue;
    if (typeof v === "string") out[k] = v.length > TEXT_KEPT ? `${v.slice(0, TEXT_KEPT - 1)}…` : v;
    else if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v;
    // Nested values are left out: a hook's own fields are flat, and anything nested is tool data.
  }
  return out;
}

function formatOf(asked: string | null, value: unknown): Format {
  if (asked === "hook") return "FEED_FORMAT_HOOK";
  if (asked === "events") return "FEED_FORMAT_TRACE_EVENTS";
  if (asked === "beat") return "FEED_FORMAT_BEAT";
  if (asked === "otlp") return "FEED_FORMAT_OTLP_JSON";
  if (Array.isArray(value) || (value && typeof value === "object" && Array.isArray((value as { events?: unknown }).events))) return "FEED_FORMAT_TRACE_EVENTS";
  if (value && typeof value === "object" && "resourceSpans" in value) return "FEED_FORMAT_OTLP_JSON";
  if (value && typeof value === "object" && "hook_event_name" in value) return "FEED_FORMAT_HOOK";
  return "FEED_FORMAT_BEAT";
}

const sourceOf = (req: IncomingMessage) => String(req.headers["x-diorama-source"] ?? "").slice(0, 40);
const isJson = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

function refuse(res: ServerResponse, status: number, why: string) {
  res.statusCode = status;
  res.setHeader("content-type", "text/plain");
  res.end(why);
}

function read(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("too large"));
        req.destroy();
      } else parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}
