import { create, fromJsonString, toJson, toJsonString } from "@bufbuild/protobuf";
import { FeedFormat, FeedMessageSchema, type FeedRecording, FeedRecordingSchema } from "@surfaces-ui/proto";
import type { TraceEvent } from "@surfaces-ui/trace";
import { type FeedMessageJson, LiveFeed } from "./feed.js";

/**
 * Recordings: a run kept to be played again (`FeedRecording`, proto/surfaces/v1/feed.proto). The page saves the trace
 * events it read, as one message, whatever the source: not the spans or hooks a harness sent, which can carry the
 * harness's own prompts and more than a story needs. A recording made elsewhere may hold any feed messages; they are
 * read as the live feed reads them. A recording plays anywhere the page does, with no feed and no server: a static
 * site, the desktop app, a phone.
 */
export interface Recording {
  title: string;
  description: string;
  recordedAtMs: number;
  messages: FeedMessageJson[];
  sessionAgents: Record<string, string>;
  agentNames: Record<string, string>;
}

/** A listed recording a page can fetch: `recordings/index.json` beside the page. */
export interface RecordingEntry {
  file: string;
  title: string;
  description: string;
}

/** Writes a recording as proto3 JSON. */
export function recordingJson(r: { title: string; description?: string; messages: readonly FeedMessageJson[]; sessionAgents?: Record<string, string>; agentNames?: Record<string, string> }): string {
  const message = create(FeedRecordingSchema, {
    title: r.title,
    description: r.description ?? "",
    recordedAtMs: BigInt(Date.now()),
    messages: r.messages.map((m, i) =>
      create(FeedMessageSchema, {
        seq: BigInt(Math.round(Number(m.seq)) || i + 1),
        receivedAtMs: BigInt(Math.round(Number(m.receivedAtMs)) || 0),
        format: FeedFormat[m.format.replace(/^FEED_FORMAT_/, "") as keyof typeof FeedFormat] ?? FeedFormat.UNSPECIFIED,
        json: m.json ?? "",
        protobuf: m.protobuf ? Uint8Array.from(atob(m.protobuf), (c) => c.charCodeAt(0)) : new Uint8Array(),
        source: m.source ?? "",
      }),
    ),
    sessionAgents: r.sessionAgents ?? {},
    agentNames: r.agentNames ?? {},
  });
  return toJsonString(FeedRecordingSchema, message, { prettySpaces: 1 });
}

/** Trace events, from the crew, a Loom run or a file, as a recording of one message. */
export function traceRecordingJson(events: readonly TraceEvent[], title: string, description = "", agentNames: Record<string, string> = {}): string {
  const at = Math.round(events[0]?.time ?? Date.now());
  return recordingJson({
    title,
    description,
    messages: [{ seq: "1", receivedAtMs: String(at), format: "FEED_FORMAT_TRACE_EVENTS", json: JSON.stringify({ events }), source: "diorama" }],
    agentNames,
  });
}

/** Reads a recording. Throws, with the reason, when the text is not one. */
export function parseRecording(text: string): Recording {
  const r: FeedRecording = fromJsonString(FeedRecordingSchema, text, { ignoreUnknownFields: true });
  if (!r.messages.length) throw new Error("it holds no messages");
  return {
    title: r.title,
    description: r.description,
    recordedAtMs: Number(r.recordedAtMs),
    messages: r.messages.map((m) => {
      const json = toJson(FeedMessageSchema, m, { alwaysEmitImplicit: true }) as unknown as FeedMessageJson;
      return { ...json, seq: String(m.seq), receivedAtMs: String(m.receivedAtMs) };
    }),
    sessionAgents: { ...r.sessionAgents },
    agentNames: { ...r.agentNames },
  };
}

/** A recording read whole, as the trace events and names the world is drawn from. */
export function replayEvents(r: Recording): { events: TraceEvent[]; names: Record<string, string> } {
  const feed = new LiveFeed();
  for (const m of r.messages) feed.read(m);
  for (const [session, agent] of Object.entries(r.sessionAgents)) feed.nameSession(session, agent);
  return { events: feed.events(), names: { ...r.agentNames, ...feed.names } };
}
