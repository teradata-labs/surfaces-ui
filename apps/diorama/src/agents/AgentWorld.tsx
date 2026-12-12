import { Button, Notice, SegmentedControl, Select, StatusBadge, type StatusTone, Switch, TextField, Workspace, type WorkspaceLayout } from "@surfaces-ui/components";
import { type TraceEvent, type TraceStatus, createRecorder } from "@surfaces-ui/trace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveFile, savedText } from "../desktop.js";
import { Slider } from "../panels/controls.js";
import { type Playhead, type StageSeek, StagePanel } from "../panels/StagePanel.js";
import { LOOKS, type Look, type Story, THEMES, type Theme, shotStarts } from "../story/schema.js";
import { LOOK_INFO, THEME_INFO } from "../story/presets.js";
import { AGENTS, CREW_NAMES, type CrewRun, DEFAULT_WORLD, SERVICES, type ServiceName, TASK, type WorldSettings, runCrew } from "./crew.js";
import { type Recording, type RecordingEntry, parseRecording, replayEvents, traceRecordingJson } from "./feeds/recording.js";
import { useLiveFeed } from "./feeds/useLiveFeed.js";
import { driveLoom, loomBackend } from "./loom.js";
import { BADGES, type Progress, countBeats, emptyProgress, loadProgress, mergeProgress, parseProgress, progressJson, rankOf, saveProgress, teamPoints, towardNext } from "./progress.js";
import { repairsIn, townAt } from "./town.js";
import { type Beat, type TraceWorld, type WorldMode, parseTraceFile, readTrace, worldStory } from "./traceStory.js";

const LAYOUT: WorkspaceLayout = {
  columns: [["world"], ["stage", "beats"], ["inside"]],
  columnWidths: [0.24, 0.46, 0.3],
  rowHeights: [[1], [0.64, 0.36], [1]],
};
/** On a phone the columns stack, so the stage and what happened come first, then the world and the drill-in. */
const NARROW_LAYOUT: WorkspaceLayout = {
  columns: [["stage", "beats"], ["world"], ["inside"]],
  columnWidths: [0.46, 0.24, 0.3],
  rowHeights: [[0.64, 0.36], [1], [1]],
};
const narrow = () => typeof matchMedia === "function" && matchMedia("(max-width: 40rem)").matches;

const TONE: Record<TraceStatus, StatusTone> = { ok: "success", running: "info", warning: "warning", error: "danger" };
const STATUS: Record<TraceStatus, string> = { ok: "Done", running: "Under way", warning: "Stopped", error: "Failed" };
const KIND: Record<Beat["kind"], string> = { ask: "Asked", handoff: "Handed over", visit: "Used a service", approval: "Asked you", answer: "You answered", reply: "Reported", problem: "Trouble" };

/**
 * Where the story comes from: a recorded run played again, the demo crew, the live feed any harness posts to, a Loom
 * server driven from here, or a file.
 */
type Source = "replay" | "crew" | "feed" | "loom" | "file";
/** The sources that need a Diorama server behind the page. */
const NEEDS_SERVER = new Set<Source>(["feed", "loom"]);
const SPEEDS = ["1", "2", "4"] as const;

/** An agent waiting for a person's yes or no. */
interface Pending {
  id: string;
  who: string;
  title: string;
  detail: string;
  answer(allow: boolean, reason?: string): void;
}

/**
 * Agents at work, as a story. The demo crew runs in the page; the live feed plays what any harness posts (Loom's
 * OpenTelemetry spans, Claude Code's hooks, an MCP server's beats); a Loom server can be given a task from here; or a
 * person opens a trace their own system recorded. `readTrace` turns the events into beats and `worldStory` into shots
 * on the same stage stories use, with the moments that matter made into scenes. A person picks any moment to see the
 * events behind it, answers when an agent asks, and changes the world the crew runs in while it runs.
 */
export function AgentWorld({ onOpenAsStory }: { onOpenAsStory(story: Story): void }) {
  const recorder = useMemo(() => createRecorder({ limit: 5000 }), []);
  const [recorded, setRecorded] = useState<readonly TraceEvent[]>([]);
  const [fileEvents, setFileEvents] = useState<{ name: string; events: readonly TraceEvent[] }>({ name: "", events: [] });
  const [source, setSource] = useState<Source>(() => (new URLSearchParams(location.search).get("source") as Source | null) ?? "replay");
  const feed = useLiveFeed(source === "feed");
  const replay = useReplay(source === "replay");
  const [settings, setSettings] = useState<WorldSettings>(DEFAULT_WORLD);
  // The crew reads this object as it runs, so a change to the world reaches agents already at work.
  const live = useRef<WorldSettings>(structuredClone(DEFAULT_WORLD)).current;
  const [run, setRun] = useState<{ stop(): void } | undefined>();
  const [pending, setPending] = useState<Pending | undefined>();
  const [selected, setSelected] = useState<string | undefined>();
  const [follow, setFollow] = useState(true);
  const [seek, setSeek] = useState<StageSeek>({ time: 0, nonce: 0 });
  const [message, setMessage] = useState<string | undefined>();
  const [mode, setMode] = useState<WorldMode>(() => (new URLSearchParams(location.search).get("world") === "work" ? "work" : "life"));
  const [progress, setProgress] = useState<Progress>(loadProgress);
  // The latest progress, whatever render a callback or effect was made in: counting a beat and adding a file from
  // another device must never start from an older copy and write over the other.
  const latest = useRef(progress);
  const keep = useCallback((next: Progress) => {
    latest.current = next;
    setProgress(next);
    saveProgress(next);
  }, []);
  /** What to celebrate on which beat: a rank reached or a badge earned, found when the beat was first counted. */
  const [cheers, setCheers] = useState<Record<string, string>>({});
  /** What each beat earned when it was first counted: the town grows in the shot that paid for it. */
  const [gains, setGains] = useState<Record<string, number>>({});
  const [look, setLook] = useState<Look>("toon");
  const [theme, setTheme] = useState<Theme>("meadow");
  const playhead = useRef<Playhead>({ time: 0 }).current;

  useEffect(() => {
    Object.assign(live, structuredClone(settings));
  }, [settings, live]);

  useEffect(() => recorder.subscribe((log) => setRecorded(log.events)), [recorder]);

  // A page with no server behind it (a static site) has no feed and no Loom to reach.
  useEffect(() => {
    if (feed.server === false && NEEDS_SERVER.has(source)) setSource("replay");
  }, [feed.server, source]);

  const events = source === "feed" ? feed.events : source === "file" ? fileEvents.events : source === "replay" ? replay.events : recorded;
  const names = source === "crew" ? CREW_NAMES : source === "feed" ? feed.names : source === "replay" ? replay.names : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const whole = useMemo(() => readTrace(events, names ? { names } : {}), [events, source]);
  // A replay shows the run as far as it has got: the moments so far, and the totals of what had happened by then.
  const cut = source === "replay" ? whole.beats[replay.shown - 1]?.time : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo<TraceWorld>(() => {
    if (source !== "replay" || replay.shown >= whole.beats.length) return whole;
    const sofar = cut === undefined ? [] : events.filter((e) => e.time <= cut);
    return { ...whole, beats: whole.beats.slice(0, replay.shown), totals: readTrace(sofar, names ? { names } : {}).totals };
  }, [whole, replay.shown, source]);
  const index = world.beats.findIndex((b) => b.id === selected);
  // The stage holds 24 shots: the latest, or those around the moment a person picked.
  const from = index >= 0 && (index < world.beats.length - 24 || !follow) ? Math.max(0, Math.min(index - 8, world.beats.length - 24)) : undefined;
  const beatsKey = world.beats.map((b) => `${b.id}:${b.status}:${b.weight}:${b.repeats ?? 1}`).join("|");

  // Every beat that has played earns its points once, kept in this browser.
  useEffect(() => {
    const before = latest.current;
    const { progress: next, awards, gains: earned } = countBeats(before, world);
    if (next.counted.length === before.counted.length && next.counted.at(-1) === before.counted.at(-1)) return;
    keep(next);
    setGains((g) => ({ ...g, ...earned }));
    if (awards.length) {
      setCheers((c) => {
        const out = { ...c };
        // A new rank says more than a badge: it goes first.
        for (const a of [...awards].sort((x, y) => (x.kind === y.kind ? 0 : x.kind === "level" ? -1 : 1))) out[a.beatId] ??= a.text;
        return out;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatsKey]);
  const ranks = useMemo(
    () => Object.fromEntries(world.actors.filter((a) => a.kind === "agent").map((a) => [a.id, rankOf(progress.members[a.source]?.points ?? 0)])),
    [world.actors, progress],
  );
  // What was still broken when this run began, as the run's own service ids: snapshotted as its first beat arrives,
  // before that beat is counted.
  const firstBeat = world.beats[0]?.id;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const brokenAtStart = useMemo(() => progress.broken ?? [], [firstBeat, source]);
  const brokenBefore = world.actors.filter((a) => a.kind === "service" && brokenAtStart.includes(a.source)).map((a) => a.id);
  // The town as it stood before this run's beats, so it can grow during them.
  const total = teamPoints(progress);
  const townBefore = total - world.beats.reduce((n, b) => n + (gains[b.id] ?? 0), 0);
  const shapeKey = `${beatsKey}@${from ?? "end"}:${mode}:${look}:${theme}:${JSON.stringify(ranks)}:${Object.keys(cheers).length}:${townBefore}:${Object.keys(gains).length}:${brokenBefore.join(",")}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const built = useMemo(() => worldStory(world, { from, mode, ranks, banners: cheers, town: { points: townBefore, gains }, look, theme, brokenBefore }), [shapeKey]);
  const beat = index >= 0 ? world.beats[index] : undefined;

  // Following a live run: each new beat plays as it arrives.
  const last = world.beats.at(-1);
  useEffect(() => {
    if (!follow || !last || source === "file") return;
    setSelected(last.id);
    const shot = built.links.find((l) => l.beat.id === last.id)?.shotIndex;
    if (shot !== undefined) setSeek({ time: shotStarts(built.story)[shot]! + 0.001, nonce: Date.now(), play: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id, last?.status]);

  // A replay moves on when the moment on stage has played: big moments hold longer, as they do live.
  useEffect(() => {
    if (source !== "replay" || !replay.playing || replay.shown >= whole.beats.length) return;
    const current = world.beats.at(-1);
    const shot = current ? built.links.find((l) => l.beat.id === current.id)?.shotIndex : undefined;
    const seconds = shot === undefined ? 0.6 : (built.story.shots[shot]?.duration ?? 2);
    const timer = setTimeout(replay.next, (seconds * 1000) / replay.speed);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, replay.playing, replay.shown, replay.speed, whole.beats.length]);

  const showBeat = (b: Beat) => {
    setFollow(false);
    setSelected(b.id);
  };
  // After a pick re-windows the story, move the stage to that beat's shot.
  useEffect(() => {
    if (follow || !selected) return;
    const shot = built.links.find((l) => l.beat.id === selected)?.shotIndex;
    if (shot !== undefined) setSeek({ time: shotStarts(built.story)[shot]! + 0.001, nonce: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, built]);

  const onShot = useCallback(
    (shotIndex: number) => {
      const link = built.links[shotIndex];
      if (link && !follow) setSelected(link.beat.id);
    },
    [built, follow],
  );

  const waitForYou = (ask: { id: string; who: string; title: string; detail: string }) =>
    new Promise<{ allow: boolean; reason?: string }>((resolve) => {
      setPending({
        ...ask,
        answer: (allow, reason) => {
          setPending(undefined);
          resolve({ allow, ...(reason ? { reason } : {}) });
        },
      });
    });

  const fresh = (next: Source) => {
    run?.stop();
    pending?.answer(false, "Stopped");
    recorder.clear();
    setSource(next);
    setFollow(true);
    setSelected(undefined);
    setMessage(undefined);
  };

  const startCrew = () => {
    fresh("crew");
    const crew: CrewRun = runCrew(recorder, live, (ask) => waitForYou({ id: ask.id, who: AGENTS[ask.agent].name, title: ask.title, detail: ask.detail }));
    setRun(crew);
    void crew.done.then(
      () => setRun((r) => (r === crew ? undefined : r)),
      (e: Error) => {
        setMessage(`The crew stopped: ${e.message}`);
        setRun(undefined);
      },
    );
  };

  const startLoom = (agentId: string, task: string) => {
    fresh("loom");
    const stopper = new AbortController();
    const handle = { stop: () => stopper.abort() };
    setRun(handle);
    void driveLoom(recorder, loomBackend(), agentId, task, (ask) => waitForYou({ id: ask.id, who: agentId, title: ask.title, detail: ask.detail }), stopper.signal)
      .then(({ error }) => error && setMessage(`Loom: ${error}`))
      .catch((e: Error) => setMessage(`Loom: ${e.message}`))
      .finally(() => setRun((r) => (r === handle ? undefined : r)));
  };

  const stop = () => {
    run?.stop();
    pending?.answer(false, "Stopped");
    setRun(undefined);
  };

  const load = async (file: File) => {
    try {
      const loaded = parseTraceFile(await file.text());
      fresh("file");
      setFileEvents({ name: file.name, events: loaded });
      setFollow(false);
      setMessage(`Read ${loaded.length} events from ${file.name}.`);
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${(e as Error).message}`);
    }
  };
  const saveRecording = async () => {
    const title = source === "feed" ? `Live feed${feed.sources.length ? ` (${feed.sources.join(", ")})` : ""}` : source === "crew" ? "The demo crew" : source === "loom" ? "A Loom run" : source === "replay" ? replay.title : fileEvents.name;
    // What the page read, not what the harness sent: names, statuses, timings and short text, safe to pass on.
    const name = "agent-run.recording.json";
    const where = await Promise.resolve()
      .then(() => saveFile(new Blob([traceRecordingJson(events, title, world.task, names ?? {})], { type: "application/json" }), name))
      .catch((e: Error) => {
        setMessage(`Not saved: ${e.message}`);
        return "";
      });
    const said = savedText(where, name);
    if (said) setMessage(said);
  };
  const saveTrace = async () => {
    const name = "agent-trace.json";
    const where = await saveFile(new Blob([JSON.stringify({ events }, null, 1)], { type: "application/json" }), name).catch((e: Error) => {
      setMessage(`Not saved: ${e.message}`);
      return "";
    });
    const text = savedText(where, name);
    if (text) setMessage(text);
  };

  const state = pending
    ? "Waiting for you"
    : run
      ? "At work"
      : source === "feed"
        ? FEED_STATE[feed.status]
        : source === "replay"
          ? !replay.recording
            ? "Pick a recording"
            : replay.shown >= whole.beats.length
              ? "Played to the end"
              : replay.playing
                ? "Playing"
                : "Paused"
          : events.length ? (source === "file" ? `From ${fileEvents.name}` : "Finished") : "Not started";
  const set = <K extends keyof WorldSettings>(key: K, value: WorldSettings[K]) => setSettings((s) => ({ ...s, [key]: value }));
  const showPending = () => {
    const b = pending && world.beats.find((x) => x.approvalId === pending.id && x.kind === "approval");
    if (b) showBeat(b);
  };

  return (
    <Workspace
      label="Agent world panels"
      height="calc(100dvh - 3.5rem)"
      defaultLayout={narrow() ? NARROW_LAYOUT : LAYOUT}
      panels={[
        {
          id: "world",
          title: "The world they run in",
          shortTitle: "World",
          icon: "settings",
          content: (
            <div className="dio-form">
              <SegmentedControl<Source>
                label="Where the story comes from"
                value={source}
                options={[
                  { value: "replay", label: "Recorded" },
                  { value: "crew", label: "Demo crew" },
                  ...(feed.server === false
                    ? []
                    : [
                        { value: "feed" as const, label: "Live feed" },
                        { value: "loom" as const, label: "Loom" },
                      ]),
                ]}
                onChange={(v) => fresh(v)}
              />
              <div className="dio-row">
                <StatusBadge label={state} tone={pending ? "warning" : run || (source === "feed" && feed.status === "live") || (source === "replay" && replay.playing) ? "info" : "neutral"} />
                {run ? (
                  <Button size="sm" variant="quiet" onClick={stop}>
                    Stop
                  </Button>
                ) : null}
              </div>
              <SegmentedControl<WorldMode>
                label="Show the work as"
                value={mode}
                options={[
                  { value: "life", label: "Everyday life" },
                  { value: "work", label: "Workplace" },
                ]}
                onChange={setMode}
              />
              <div className="dio-row">
                <Select label="Look" value={look} options={LOOKS.map((l) => ({ value: l, label: LOOK_INFO[l].label }))} onChange={(v) => setLook(v as Look)} />
                <Select label="Setting" value={theme} options={THEMES.map((t) => ({ value: t, label: THEME_INFO[t].label }))} onChange={(v) => setTheme(v as Theme)} />
              </div>
              {pending ? <ApprovalBox pending={pending} onShow={showPending} /> : null}
              {source === "replay" ? (
                <ReplayControls replay={replay} shown={Math.min(replay.shown, whole.beats.length)} total={whole.beats.length} onPick={() => (setFollow(true), setSelected(undefined))} />
              ) : source === "crew" ? (
                <CrewControls settings={settings} set={set} started={events.length > 0} onRun={startCrew} />
              ) : source === "feed" ? (
                <FeedControls base={feed.base} sources={feed.sources} count={events.length} onClear={() => (feed.clear(), setSelected(undefined))} />
              ) : source === "loom" ? (
                <LoomControls busy={!!run} onSend={startLoom} />
              ) : null}
              <fieldset>
                <legend>Traces</legend>
                <p className="dio-muted">Any trace a Surfaces UI recorder made plays here: agent turns, service calls and handoffs.</p>
                <div className="dio-row">
                  <label className="dio-file">
                    <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} />
                    <span>Open a trace…</span>
                  </label>
                  <Button size="sm" variant="quiet" onClick={() => void saveRecording()} disabled={!events.length}>
                    Save as a recording
                  </Button>
                  <Button size="sm" variant="quiet" onClick={() => void saveTrace()} disabled={!events.length}>
                    Save this trace
                  </Button>
                  <Button size="sm" variant="quiet" onClick={() => onOpenAsStory(built.story)} disabled={!world.beats.length}>
                    Open as a story
                  </Button>
                </div>
              </fieldset>
              <TownPanel world={world} points={total} brokenBefore={brokenBefore} elsewhere={(progress.broken ?? []).filter((p) => !world.actors.some((a) => a.kind === "service" && a.source === p))} />
              <CrewProgress
                world={world}
                progress={progress}
                onSave={async () => {
                  const name = "diorama-progress.json";
                  const where = await Promise.resolve()
                    .then(() => saveFile(new Blob([progressJson(latest.current)], { type: "application/json" }), name))
                    .catch((e: Error) => {
                      setMessage(`Not saved: ${e.message}`);
                      return "";
                    });
                  const said = savedText(where, name);
                  if (said) setMessage(said);
                }}
                onAdd={async (file) => {
                  try {
                    const text = await file.text();
                    const merged = mergeProgress(latest.current, parseProgress(text, latest.current.device));
                    keep(merged);
                    setMessage(`Added the progress in ${file.name}: ${teamPoints(merged)} points in all.`);
                  } catch (e) {
                    setMessage(`Could not add ${file.name}: ${(e as Error).message}`);
                  }
                }}
                onReset={() => {
                  const fresh = emptyProgress();
                  keep(fresh);
                  setCheers({});
                  setGains({});
                }}
              />
              {message ? (
                <p className="dio-muted" role="status">
                  {message}
                </p>
              ) : null}
            </div>
          ),
        },
        {
          id: "stage",
          title: "Stage",
          icon: "surface",
          fill: true,
          content: <StagePanel story={built.story} playhead={playhead} seek={seek} onShot={onShot} overlay={<Hud world={world} waiting={!!pending || world.beats.some((b) => b.moment === "waiting")} />} />,
        },
        {
          id: "beats",
          title: `What happened (${world.beats.length})`,
          shortTitle: "Happened",
          icon: "history",
          content: (
            <div className="dio-form">
              <Switch label="Follow the run" checked={follow} onChange={setFollow} />
              {world.beats.length > 24 ? (
                <p className="dio-muted">
                  The stage shows moments {built.from + 1} to {built.from + built.links.length}; pick another to move it.
                </p>
              ) : null}
              {world.beats.length ? (
                <ol className="dio-beats" aria-label="What happened, in order">
                  {world.beats.map((b, i) => (
                    <li key={b.id} data-weight={b.weight}>
                      <button type="button" aria-current={b.id === selected ? "true" : undefined} onClick={() => showBeat(b)}>
                        <span className="dio-beat-n">{i + 1}</span>
                        <span className="dio-beat-title">{b.title}</span>
                        <StatusBadge label={b.kind === "approval" && b.status === "running" ? "Waiting" : STATUS[b.status]} tone={TONE[b.status]} />
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="dio-muted">{EMPTY[source]}</p>
              )}
            </div>
          ),
        },
        {
          id: "inside",
          title: "Inside this moment",
          shortTitle: "Inside",
          icon: "search",
          fill: true,
          content: <Inside beat={beat} events={events} pending={pending} />,
        },
      ]}
    />
  );
}

const FEED_STATE = { off: "Not following", connecting: "Connecting", live: "Following the feed", lost: "Reconnecting" } as const;
const EMPTY: Record<Source, string> = {
  replay: "Pick a recording, and its moments appear here as they play.",
  crew: "Run the crew, and each thing that happens appears here.",
  feed: "Nothing on the feed yet. Point a harness at it, and each thing its agents do appears here.",
  loom: "Give a Loom agent a task, and each thing it does appears here.",
  file: "This trace has no agent turns, service calls or handoffs.",
};

function CrewControls({ settings, set, started, onRun }: { settings: WorldSettings; set: <K extends keyof WorldSettings>(key: K, value: WorldSettings[K]) => void; started: boolean; onRun(): void }) {
  return (
    <>
      <p className="dio-muted">
        A crew of four agents with one job: “{TASK}” Change their world before or while they work, and watch what they do about it.
      </p>
      <div className="dio-row">
        <Button variant="primary" size="sm" onClick={onRun}>
          {started ? "Run again" : "Run the crew"}
        </Button>
      </div>
      <fieldset>
        <legend>Services</legend>
        {(Object.keys(SERVICES) as ServiceName[]).map((name) => (
          <Switch key={name} label={`${name} is open`} description={SERVICES[name].what} checked={settings.open[name]} onChange={(open) => set("open", { ...settings.open, [name]: open })} />
        ))}
      </fieldset>
      <fieldset>
        <legend>What the warehouse holds</legend>
        <Slider label="This week's sales" min={-30} max={40} step={1} unit="%" value={settings.salesChange} onChange={(v) => set("salesChange", v)} />
      </fieldset>
      <SegmentedControl<WorldSettings["sending"]>
        label={`When ${AGENTS.writer.name} wants to send`}
        value={settings.sending}
        options={[
          { value: "ask", label: "Ask me" },
          { value: "allow", label: "Always yes" },
          { value: "deny", label: "Always no" },
        ]}
        onChange={(v) => set("sending", v)}
      />
      <TextField label="A note to the crew" value={settings.note} help="Every agent reads it on its next turn. Try “three bullet points”." onChange={(v) => set("note", v)} />
      <Slider label="Pace" min={0} max={1200} step={50} unit=" ms" value={settings.pace} onChange={(v) => set("pace", v)} />
    </>
  );
}

/** Where to point a harness. */
function FeedControls({ base, sources, count, onClear }: { base: string; sources: string[]; count: number; onClear(): void }) {
  return (
    <>
      <p className="dio-muted">
        Any harness can tell this story as it runs. {count ? `${count} events so far${sources.length ? `, from ${sources.join(", ")}` : ""}.` : ""}
      </p>
      <dl className="dio-feed-help">
        <dt>Loom, or anything that exports OpenTelemetry</dt>
        <dd>
          <code>{base}/v1/traces</code>
        </dd>
        <dt>Claude Code</dt>
        <dd>
          The <code>diorama-stream</code> plugin posts its hooks to <code>{base}/api/diorama/feed</code>
        </dd>
        <dt>An MCP server, a script</dt>
        <dd>
          <code>POST {base}/api/diorama/feed</code> with <code>{`{"kind":"visit","actor":"Planner","other":"Calendar","text":"list"}`}</code>
        </dd>
      </dl>
      <div className="dio-row">
        <Button size="sm" variant="quiet" onClick={onClear} disabled={!count}>
          Start over
        </Button>
      </div>
    </>
  );
}

/** A task for one of a Loom server's agents. */
function LoomControls({ busy, onSend }: { busy: boolean; onSend(agentId: string, task: string): void }) {
  const [agents, setAgents] = useState<{ id: string; name: string; description: string }[] | undefined>();
  const [problem, setProblem] = useState("");
  const [agent, setAgent] = useState("");
  const [task, setTask] = useState("");
  useEffect(() => {
    let alive = true;
    loomBackend()
      .describeAgents()
      .then((r) => {
        if (!alive) return;
        setAgents(r.agents.map((a) => ({ id: a.id, name: a.name, description: a.description })));
        setAgent((a) => a || r.agents[0]?.id || "");
      })
      .catch((e: Error) => alive && setProblem(e.message));
    return () => {
      alive = false;
    };
  }, []);
  if (problem)
    return (
      <Notice tone="warning">
        No Loom server answered ({problem}). Start one (<code>looms serve</code>), or set <code>LOOM_URL</code> where Diorama runs, then pick Loom again.
      </Notice>
    );
  if (!agents) return <p className="dio-muted">Asking Loom for its agents…</p>;
  if (!agents.length) return <p className="dio-muted">This Loom server has no agents yet.</p>;
  return (
    <>
      <fieldset>
        <legend>Agent</legend>
        <div className="dio-row">
          {agents.map((a) => (
            <Button key={a.id} size="sm" variant={a.id === agent ? "primary" : "quiet"} aria-pressed={a.id === agent} onClick={() => setAgent(a.id)}>
              {a.name}
            </Button>
          ))}
        </div>
        {agents.find((a) => a.id === agent)?.description ? <p className="dio-muted">{agents.find((a) => a.id === agent)!.description}</p> : null}
      </fieldset>
      <TextField label="The task" value={task} onChange={setTask} help="Each tool the agent uses becomes a building it visits." />
      <div className="dio-row">
        <Button variant="primary" size="sm" disabled={busy || !agent || !task.trim()} onClick={() => onSend(agent, task.trim())}>
          Send to Loom
        </Button>
      </div>
      <p className="dio-muted">To watch Loom whoever starts it, workflows included, send its spans to the live feed instead.</p>
    </>
  );
}

/** The run in numbers, over the stage. */
function Hud({ world, waiting }: { world: TraceWorld; waiting: boolean }) {
  const t = world.totals;
  if (!world.beats.length) return null;
  return (
    <ul className="dio-hud" aria-label="The run in numbers">
      <li>
        {t.agents} {t.agents === 1 ? "agent" : "agents"}
      </li>
      <li>
        {t.calls} {t.calls === 1 ? "call" : "calls"}
      </li>
      {t.errors ? <li data-tone="bad">{t.errors} failed</li> : null}
      {t.tokens ? <li>{t.tokens >= 1000 ? `${(t.tokens / 1000).toFixed(1)}k` : t.tokens} tokens</li> : null}
      {t.costUsd ? <li>${t.costUsd.toFixed(t.costUsd < 1 ? 3 : 2)}</li> : null}
      {waiting ? <li data-tone="bad">Waiting for you</li> : null}
    </ul>
  );
}

function ApprovalBox({ pending, onShow }: { pending: Pending; onShow?: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <Notice tone="warning">
      <strong>{pending.who} asks you:</strong> {pending.title} {pending.detail}
      <TextField label="Why (optional)" value={reason} onChange={setReason} />
      <div className="dio-row">
        <Button variant="primary" size="sm" onClick={() => pending.answer(true, reason)}>
          Allow
        </Button>
        <Button size="sm" onClick={() => pending.answer(false, reason)}>
          Say no
        </Button>
        {onShow ? (
          <Button size="sm" variant="quiet" onClick={onShow}>
            Show me
          </Button>
        ) : null}
      </div>
    </Notice>
  );
}

/** The events behind one beat: what was asked, each step, each call with what went in and what came back, the reply. */
function Inside({ beat, events, pending }: { beat: Beat | undefined; events: readonly TraceEvent[]; pending: Pending | undefined }) {
  if (!beat) return <p className="dio-muted dio-pad">Pick a moment on the stage or in the list to see what happened inside it.</p>;
  const byId = new Map(events.map((e) => [e.id, e]));
  const shown = [...new Set(beat.eventIds)].map((id) => byId.get(id)).filter((e): e is TraceEvent => !!e);
  return (
    <div className="dio-form">
      <p className="dio-inside-caption">{beat.caption}</p>
      <p className="dio-muted">
        {KIND[beat.kind]} · {new Date(beat.time).toLocaleTimeString()}
      </p>
      {pending && beat.kind === "approval" && beat.approvalId === pending.id ? <ApprovalBox pending={pending} /> : null}
      {shown.map((e) => (
        <EventCard key={e.id} event={e} />
      ))}
    </div>
  );
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function EventCard({ event }: { event: TraceEvent }) {
  const d = rec(event.detail);
  const request = rec(d.request);
  const input = rec(request.input);
  const steps = Array.isArray(d.steps) ? (d.steps as Record<string, unknown>[]) : [];
  const approvals = Array.isArray(d.approvals) ? (d.approvals as Record<string, unknown>[]) : [];
  const error = rec(d.error);
  return (
    <section className="dio-event" aria-label={`${event.kind}: ${event.name}`}>
      <header>
        <span className="dio-event-kind">{event.kind}</span>
        <strong>{event.name}</strong>
        <StatusBadge label={STATUS[event.status]} tone={TONE[event.status]} />
        {event.durationMs !== undefined ? <span className="dio-muted">{Math.round(event.durationMs)} ms</span> : null}
      </header>
      {event.kind === "agent" ? (
        <dl>
          <dt>Agent</dt>
          <dd>{String(request.agentId || "—")}</dd>
          <dt>{input.case === "approval" ? "Your answer" : "Asked"}</dt>
          <dd>{input.case === "approval" ? `${input.allow ? "Allow" : "No"}${input.reason ? `: ${String(input.reason)}` : ""}` : String(input.text ?? input.case ?? "")}</dd>
          {steps.length ? (
            <>
              <dt>Steps</dt>
              <dd>
                <ol className="dio-steps">
                  {steps.map((s, i) => (
                    <li key={i}>
                      {String(s.title)}
                      {s.tool ? <code> {String(s.tool)}</code> : null}
                      {s.detail ? <span className="dio-muted"> — {String(s.detail)}</span> : null}
                    </li>
                  ))}
                </ol>
              </dd>
            </>
          ) : null}
          {approvals.map((a, i) => (
            <span key={i}>
              <dt>Asked you</dt>
              <dd>{String(a.title)}</dd>
            </span>
          ))}
          {d.text ? (
            <>
              <dt>Replied</dt>
              <dd>{String(d.text)}</dd>
            </>
          ) : null}
          {error.message ? (
            <>
              <dt>Error</dt>
              <dd>{String(error.message)}</dd>
            </>
          ) : null}
        </dl>
      ) : event.kind === "service" ? (
        <dl>
          <dt>Sent</dt>
          <dd>
            <code>{JSON.stringify(d.request ?? {})}</code>
          </dd>
          <dt>{error.message ? "Error" : "Came back"}</dt>
          <dd>{error.message ? String(error.message) : <code>{JSON.stringify(d.response ?? {})}</code>}</dd>
        </dl>
      ) : event.kind === "event" && d.from ? (
        <dl>
          <dt>From → to</dt>
          <dd>
            {String(d.from)} → {String(d.to)}
          </dd>
          <dt>Said</dt>
          <dd>{String(d.text)}</dd>
        </dl>
      ) : null}
      <details>
        <summary>The whole event</summary>
        <pre>{JSON.stringify(event, null, 2)}</pre>
      </details>
    </section>
  );
}

interface Replay {
  entries: RecordingEntry[] | undefined;
  /** The file of the recording picked from the list, or "" for one opened from disk. */
  file: string;
  title: string;
  recording: Recording | undefined;
  problem: string;
  events: readonly TraceEvent[];
  names: Record<string, string>;
  shown: number;
  playing: boolean;
  speed: number;
  pick(entry: RecordingEntry): void;
  open(file: File): void;
  next(): void;
  restart(): void;
  toggle(): void;
  toEnd(): void;
  setSpeed(speed: number): void;
}

/**
 * Recorded runs played again, moment by moment, with no server: the list is `recordings/index.json` beside the page.
 * The first recording starts by itself, so a person landing on the page sees a run at once.
 */
function useReplay(on: boolean): Replay {
  const [entries, setEntries] = useState<RecordingEntry[] | undefined>();
  const [file, setFile] = useState("");
  const [recording, setRecording] = useState<Recording | undefined>();
  const [problem, setProblem] = useState("");
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const base = import.meta.env.BASE_URL;

  const start = (r: Recording, from: string) => {
    setRecording(r);
    setFile(from);
    setProblem("");
    setShown(0);
    setPlaying(true);
  };
  const pick = (entry: RecordingEntry) => {
    setFile(entry.file);
    fetch(`${base}recordings/${entry.file}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`the page's server answered ${r.status}`))))
      .then((text) => start(parseRecording(text), entry.file))
      .catch((e: Error) => setProblem(`Could not play ${entry.title}: ${e.message}`));
  };

  useEffect(() => {
    if (!on || entries) return;
    let alive = true;
    fetch(`${base}recordings/index.json`)
      .then((r) => (r.ok ? (r.json() as Promise<RecordingEntry[]>) : []))
      .then((list) => {
        if (!alive) return;
        const valid = Array.isArray(list) ? list.filter((e) => e && typeof e.file === "string" && typeof e.title === "string") : [];
        setEntries(valid);
        if (!recording && valid[0]) pick(valid[0]);
      })
      .catch(() => alive && setEntries([]));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  const played = useMemo(() => (recording ? replayEvents(recording) : { events: [] as TraceEvent[], names: {} }), [recording]);
  return {
    entries,
    file,
    title: recording?.title || "A recording",
    recording,
    problem,
    events: played.events,
    names: played.names,
    shown,
    playing,
    speed,
    pick,
    open: (f) => {
      void f
        .text()
        .then((text) => start(parseRecording(text), ""))
        .catch((e: Error) => setProblem(`Could not read ${f.name}: ${e.message}`));
    },
    next: () => setShown((n) => n + 1),
    restart: () => {
      setShown(0);
      setPlaying(true);
    },
    toggle: () => setPlaying((p) => !p),
    toEnd: () => {
      setShown(Number.MAX_SAFE_INTEGER);
      setPlaying(false);
    },
    setSpeed,
  };
}

function ReplayControls({ replay, shown, total, onPick }: { replay: Replay; shown: number; total: number; onPick(): void }) {
  const finished = !!replay.recording && shown >= total;
  return (
    <>
      <p className="dio-muted">Runs recorded from real harnesses, played again as they happened. Each agent is a character, each tool a building; pick any moment to see what happened inside it.</p>
      {replay.entries === undefined ? <p className="dio-muted">Looking for recordings…</p> : null}
      {replay.entries?.length ? (
        <fieldset>
          <legend>Recordings</legend>
          <ul className="dio-recordings">
            {replay.entries.map((e) => (
              <li key={e.file}>
                <button
                  type="button"
                  aria-current={e.file === replay.file ? "true" : undefined}
                  onClick={() => {
                    onPick();
                    replay.pick(e);
                  }}
                >
                  <span className="dio-recording-title">{e.title}</span>
                  <span className="dio-muted">{e.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      {replay.recording ? (
        <>
          <p className="dio-muted" aria-live="polite">
            {replay.title}: moment {Math.min(shown, total)} of {total}
          </p>
          <div className="dio-row">
            {finished ? (
              <Button variant="primary" size="sm" onClick={() => (onPick(), replay.restart())}>
                Play again
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={replay.toggle}>
                {replay.playing ? "Pause" : "Play"}
              </Button>
            )}
            {!finished ? (
              <Button size="sm" variant="quiet" onClick={() => (onPick(), replay.restart())}>
                From the start
              </Button>
            ) : null}
            <Button size="sm" variant="quiet" onClick={replay.toEnd} disabled={finished}>
              Show it all
            </Button>
          </div>
          <SegmentedControl<(typeof SPEEDS)[number]>
            label="Speed"
            value={String(replay.speed) as (typeof SPEEDS)[number]}
            options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))}
            onChange={(v) => replay.setSpeed(Number(v))}
          />
        </>
      ) : null}
      {replay.problem ? <Notice tone="warning">{replay.problem}</Notice> : null}
      <div className="dio-row">
        <label className="dio-file">
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && (onPick(), replay.open(e.target.files[0]))} />
          <span>Open a recording…</span>
        </label>
      </div>
    </>
  );
}

/**
 * How far each agent, and You, have come: a rank, points toward the next, and badges. Points only go up; nothing
 * here counts days in a row or ranks one person against another.
 */
function CrewProgress({ world, progress, onSave, onAdd, onReset }: { world: TraceWorld; progress: Progress; onSave(): void; onAdd(file: File): void; onReset(): void }) {
  const people = world.actors.filter((a) => a.kind === "agent" || a.kind === "person");
  return (
    <fieldset className="dio-progress">
      <legend>How far they have come</legend>
      <p className="dio-muted">Every task, handoff and tool used earns points. A failure costs nothing, and getting going again earns more.</p>
      <ul>
        {people.map((a) => {
          const m = progress.members[a.kind === "person" ? "you" : a.source];
          const points = m?.points ?? 0;
          const { level, next, share } = towardNext(points);
          return (
            <li key={a.id}>
              <div className="dio-row">
                <strong>{a.name}</strong>
                <StatusBadge label={level.name} tone={rankOf(points) >= 3 ? "success" : "neutral"} />
                <span className="dio-muted">{points} points</span>
              </div>
              <progress max={1} value={share} aria-label={next ? `${a.name}: ${points - level.points} of ${next.points - level.points} points to ${next.name}` : `${a.name}: the top rank`} />
              {m?.badges.length ? (
                <p className="dio-badges">
                  {m.badges.map((b) => (
                    <span key={b} title={BADGES[b].about}>
                      {BADGES[b].name}
                    </span>
                  ))}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="dio-muted">Progress is kept on this device. To carry it to another, save it here and add it there: the two are added together, never written over.</p>
      <div className="dio-row">
        <Button size="sm" variant="quiet" onClick={onSave}>
          Save progress
        </Button>
        <label className="dio-file">
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && onAdd(e.target.files[0])} />
          <span>Add progress from a file…</span>
        </label>
        <Button size="sm" variant="quiet" onClick={onReset}>
          Start the points afresh
        </Button>
      </div>
    </fieldset>
  );
}

/**
 * The town and what needs fixing: how big it has grown, what goes up next, and the places whose calls failed until
 * an agent gets them working again. Problems here are things to fix, not marks against anyone.
 */
function TownPanel({ world, points, brokenBefore, elsewhere }: { world: TraceWorld; points: number; brokenBefore: string[]; elsewhere: string[] }) {
  const town = townAt(points);
  const repairs = repairsIn(world.beats, brokenBefore);
  const name = (id: string) => world.actors.find((a) => a.id === id)?.name ?? id;
  const open = repairs.filter((r) => r.fixedAt === undefined);
  const fixed = repairs.filter((r) => r.fixedAt !== undefined);
  return (
    <fieldset className="dio-progress">
      <legend>The town</legend>
      <div className="dio-row">
        <strong>{town.level}</strong>
        <span className="dio-muted">
          {town.builds} {town.builds === 1 ? "building" : "buildings"} · {points} points
        </span>
      </div>
      <progress max={1} value={town.share} aria-label={town.next ? `${points} of ${town.next.points} points to ${town.next.name}` : "Everything is built"} />
      <p className="dio-muted">{town.next ? `Next: ${town.next.name}, at ${town.next.points} points.` : "Everything is built. The crew can enjoy it."}</p>
      <h3 className="dio-subhead">Things to fix</h3>
      {open.length || elsewhere.length ? (
        <ul>
          {elsewhere.map((p) => (
            <li key={p}>
              <strong>{p}</strong> <span className="dio-muted">is still broken from an earlier run. It is fixed the next time an agent uses it and it works.</span>
            </li>
          ))}
          {open.map((r) => (
            <li key={`${r.place}-${r.brokeAt}`}>
              <strong>{name(r.place)}</strong> <span className="dio-muted">is broken: {r.what}. It is fixed when an agent uses it and it works.</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dio-muted">Nothing is broken.</p>
      )}
      {fixed.length ? (
        <ul>
          {fixed.map((r) => (
            <li key={`${r.place}-${r.brokeAt}`} className="dio-muted">
              {name(r.place)} fixed by {name(r.fixedBy ?? "")}
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
