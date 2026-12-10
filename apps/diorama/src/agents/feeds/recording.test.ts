import { describe, expect, it } from "vitest";
import { createRecorder } from "@surfaces-ui/trace";
import { CREW_NAMES, DEFAULT_WORLD, runCrew } from "../crew.js";
import { readTrace } from "../traceStory.js";
import { type FeedMessageJson, LiveFeed } from "./feed.js";
import { parseRecording, recordingJson, replayEvents, traceRecordingJson } from "./recording.js";

const hook = (seq: number, body: Record<string, unknown>): FeedMessageJson => ({
  seq: String(seq),
  receivedAtMs: String(1_700_000_000_000 + seq * 1000),
  format: "FEED_FORMAT_HOOK",
  json: JSON.stringify({ session_id: "s1", ...body }),
  source: "claude-code",
});

describe("recordings", () => {
  it("keep feed messages, and play back as the same story", () => {
    const feed = new LiveFeed();
    const messages = [
      hook(1, { hook_event_name: "UserPromptSubmit", prompt: "Tidy the readme" }),
      hook(2, { hook_event_name: "PreToolUse", tool_name: "Read", tool_use_id: "t1" }),
      hook(3, { hook_event_name: "PostToolUse", tool_name: "Read", tool_use_id: "t1" }),
      { seq: "4", receivedAtMs: "1700000004000", format: "FEED_FORMAT_OTLP_PROTOBUF", protobuf: "CgA=", source: "loom" },
      hook(5, { hook_event_name: "Stop" }),
    ];
    for (const m of messages) feed.read(m);

    const text = recordingJson({ title: "Tidying", description: "Claude tidies a readme", messages, sessionAgents: { abc: "analyst" } });
    const back = parseRecording(text);
    expect(back.title).toBe("Tidying");
    expect(back.sessionAgents).toEqual({ abc: "analyst" });
    expect(back.messages.map((m) => [m.seq, m.format])).toEqual(messages.map((m) => [m.seq, m.format]));
    expect(back.messages[3]!.protobuf).toBe("CgA=");

    const live = readTrace(feed.events(), { names: feed.names }).beats.map((b) => b.title);
    const played = replayEvents(back);
    expect(readTrace(played.events, { names: played.names }).beats.map((b) => b.title)).toEqual(live);
    expect(live).toContain("Claude → Files");
  });

  it("keep a page's own trace events, with the agents' names", async () => {
    const recorder = createRecorder({ limit: 2000 });
    await runCrew(recorder, { ...DEFAULT_WORLD, pace: 0 }, async () => ({ allow: true })).done;
    recorder.flush();
    // Spans start at fractions of a millisecond; a recording keeps whole ones in its own fields.
    const events = recorder.get().events.map((e, i) => (i === 0 ? { ...e, time: e.time + 0.526 } : e));
    const played = replayEvents(parseRecording(traceRecordingJson(events, "The demo crew", "", CREW_NAMES)));
    const titles = (w: { beats: { title: string }[] }) => w.beats.map((b) => b.title);
    expect(titles(readTrace(played.events, { names: played.names }))).toEqual(titles(readTrace(events, { names: CREW_NAMES })));
    expect(played.names).toMatchObject(CREW_NAMES);
  });

  it("refuse what is not one", () => {
    expect(() => parseRecording("{}")).toThrow(/no messages/);
    expect(() => parseRecording("not json")).toThrow();
    expect(() => parseRecording('{"messages": "x"}')).toThrow();
  });
});
