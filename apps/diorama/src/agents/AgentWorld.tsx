import { Button, Notice, SegmentedControl, StatusBadge, type StatusTone, Switch, TextField, Workspace, type WorkspaceLayout } from "@surfaces-ui/components";
import { type TraceEvent, type TraceStatus, createRecorder } from "@surfaces-ui/trace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveFile, savedText } from "../desktop.js";
import { Slider } from "../panels/controls.js";
import { type Playhead, type StageSeek, StagePanel } from "../panels/StagePanel.js";
import { type Story, shotStarts } from "../story/schema.js";
import { AGENTS, type ApprovalAsk, CREW_NAMES, type CrewRun, DEFAULT_WORLD, SERVICES, type ServiceName, TASK, type WorldSettings, runCrew } from "./crew.js";
import { type Beat, parseTraceFile, readTrace, worldStory } from "./traceStory.js";

const LAYOUT: WorkspaceLayout = {
  columns: [["world"], ["stage", "beats"], ["inside"]],
  columnWidths: [0.24, 0.46, 0.3],
  rowHeights: [[1], [0.64, 0.36], [1]],
};

const TONE: Record<TraceStatus, StatusTone> = { ok: "success", running: "info", warning: "warning", error: "danger" };
const STATUS: Record<TraceStatus, string> = { ok: "Done", running: "Under way", warning: "Stopped", error: "Failed" };
const KIND: Record<Beat["kind"], string> = { ask: "Asked", handoff: "Handed over", visit: "Used a service", approval: "Asked you", answer: "You answered", reply: "Reported", problem: "Trouble" };

interface Pending {
  ask: ApprovalAsk;
  answer(allow: boolean, reason?: string): void;
}

/**
 * Agents at work, as a story. A crew runs in the page and records a trace; or a person loads a trace their own system
 * recorded. `readTrace` turns it into beats and `worldStory` into shots on the same stage stories use. A person picks
 * any moment to see the events behind it, answers when an agent asks, and changes the world the agents run in (close
 * a service, change what it holds, set the rule for sending, leave a note) while they run.
 */
export function AgentWorld({ onOpenAsStory }: { onOpenAsStory(story: Story): void }) {
  const recorder = useMemo(() => createRecorder({ limit: 5000 }), []);
  const [events, setEvents] = useState<readonly TraceEvent[]>([]);
  const [source, setSource] = useState<"crew" | string>("crew");
  const [settings, setSettings] = useState<WorldSettings>(DEFAULT_WORLD);
  // The crew reads this object as it runs, so a change to the world reaches agents already at work.
  const live = useRef<WorldSettings>(structuredClone(DEFAULT_WORLD)).current;
  const [run, setRun] = useState<CrewRun | undefined>();
  const [pending, setPending] = useState<Pending | undefined>();
  const [selected, setSelected] = useState<string | undefined>();
  const [follow, setFollow] = useState(true);
  const [seek, setSeek] = useState<StageSeek>({ time: 0, nonce: 0 });
  const [message, setMessage] = useState<string | undefined>();
  const playhead = useRef<Playhead>({ time: 0 }).current;

  useEffect(() => {
    Object.assign(live, structuredClone(settings));
  }, [settings, live]);

  useEffect(() => recorder.subscribe((log) => setEvents(log.events)), [recorder]);

  const world = useMemo(() => readTrace(events, { names: CREW_NAMES }), [events]);
  const index = world.beats.findIndex((b) => b.id === selected);
  // The stage holds 24 shots: the latest, or those around the moment a person picked.
  const from = index >= 0 && (index < world.beats.length - 24 || !follow) ? Math.max(0, Math.min(index - 8, world.beats.length - 24)) : undefined;
  const shapeKey = world.beats.map((b) => `${b.id}:${b.status}`).join("|") + `@${from ?? "end"}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const built = useMemo(() => worldStory(world, { from }), [shapeKey]);
  const beat = index >= 0 ? world.beats[index] : undefined;

  // Following a live run: each new beat plays as it arrives.
  const last = world.beats.at(-1);
  useEffect(() => {
    if (!follow || !last || source !== "crew") return;
    setSelected(last.id);
    const shot = built.links.find((l) => l.beat.id === last.id)?.shotIndex;
    if (shot !== undefined) setSeek({ time: shotStarts(built.story)[shot]! + 0.001, nonce: Date.now(), play: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id, last?.status]);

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

  const start = () => {
    run?.stop();
    recorder.clear();
    setSource("crew");
    setFollow(true);
    setSelected(undefined);
    setMessage(undefined);
    const crew = runCrew(recorder, live, (ask) =>
      new Promise((resolve) => {
        setPending({
          ask,
          answer: (allow, reason) => {
            setPending(undefined);
            resolve({ allow, ...(reason ? { reason } : {}) });
          },
        });
      }),
    );
    setRun(crew);
    void crew.done.then(
      () => setRun((r) => (r === crew ? undefined : r)),
      (e: Error) => {
        setMessage(`The crew stopped: ${e.message}`);
        setRun(undefined);
      },
    );
  };
  const stop = () => {
    run?.stop();
    pending?.answer(false, "Stopped");
    setRun(undefined);
  };

  const load = async (file: File) => {
    try {
      const loaded = parseTraceFile(await file.text());
      run?.stop();
      recorder.clear();
      setEvents(loaded);
      setSource(file.name);
      setFollow(false);
      setSelected(undefined);
      setMessage(`Read ${loaded.length} events from ${file.name}.`);
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${(e as Error).message}`);
    }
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

  const state = pending ? "Waiting for you" : run ? "At work" : events.length ? (source === "crew" ? "Finished" : `From ${source}`) : "Not started";
  const set = <K extends keyof WorldSettings>(key: K, value: WorldSettings[K]) => setSettings((s) => ({ ...s, [key]: value }));

  return (
    <Workspace
      label="Agent world panels"
      height="calc(100dvh - 3.5rem)"
      defaultLayout={LAYOUT}
      panels={[
        {
          id: "world",
          title: "The world they run in",
          shortTitle: "World",
          icon: "settings",
          content: (
            <div className="dio-form">
              <p className="dio-muted">
                A crew of four agents with one job: “{TASK}” Change their world before or while they work, and watch what they do about it.
              </p>
              <div className="dio-row">
                <StatusBadge label={state} tone={pending ? "warning" : run ? "info" : "neutral"} />
                <Button variant="primary" size="sm" onClick={start}>
                  {events.length && source === "crew" ? "Run again" : "Run the crew"}
                </Button>
                {run ? (
                  <Button size="sm" variant="quiet" onClick={stop}>
                    Stop
                  </Button>
                ) : null}
              </div>
              {pending ? <ApprovalBox pending={pending} onShow={() => world.beats.find((b) => b.approvalId === pending.ask.id && b.kind === "approval") && showBeat(world.beats.find((b) => b.approvalId === pending.ask.id && b.kind === "approval")!)} /> : null}
              <fieldset>
                <legend>Services</legend>
                {(Object.keys(SERVICES) as ServiceName[]).map((name) => (
                  <Switch
                    key={name}
                    label={`${name} is open`}
                    description={SERVICES[name].what}
                    checked={settings.open[name]}
                    onChange={(open) => set("open", { ...settings.open, [name]: open })}
                  />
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
              <fieldset>
                <legend>Traces</legend>
                <p className="dio-muted">Any trace a Surfaces UI recorder made plays here: agent turns, service calls and handoffs.</p>
                <div className="dio-row">
                  <label className="dio-file">
                    <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} />
                    <span>Open a trace…</span>
                  </label>
                  <Button size="sm" variant="quiet" onClick={() => void saveTrace()} disabled={!events.length}>
                    Save this trace
                  </Button>
                  <Button size="sm" variant="quiet" onClick={() => onOpenAsStory(built.story)} disabled={!world.beats.length}>
                    Open as a story
                  </Button>
                </div>
              </fieldset>
              {message ? (
                <p className="dio-muted" role="status">
                  {message}
                </p>
              ) : null}
            </div>
          ),
        },
        { id: "stage", title: "Stage", icon: "surface", fill: true, content: <StagePanel story={built.story} playhead={playhead} seek={seek} onShot={onShot} /> },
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
                    <li key={b.id}>
                      <button type="button" aria-current={b.id === selected ? "true" : undefined} onClick={() => showBeat(b)}>
                        <span className="dio-beat-n">{i + 1}</span>
                        <span className="dio-beat-title">{b.title}</span>
                        <StatusBadge label={b.kind === "approval" && b.status === "running" ? "Waiting" : STATUS[b.status]} tone={TONE[b.status]} />
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="dio-muted">Run the crew, or open a trace, and each thing that happens appears here.</p>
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

function ApprovalBox({ pending, onShow }: { pending: Pending; onShow?: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <Notice tone="warning">
      <strong>{AGENTS[pending.ask.agent].name} asks you:</strong> {pending.ask.title} {pending.ask.detail}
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
  const shown = beat.eventIds.map((id) => byId.get(id)).filter((e): e is TraceEvent => !!e);
  return (
    <div className="dio-form">
      <p className="dio-inside-caption">{beat.caption}</p>
      <p className="dio-muted">
        {KIND[beat.kind]} · {new Date(beat.time).toLocaleTimeString()}
      </p>
      {pending && beat.kind === "approval" && beat.approvalId === pending.ask.id ? <ApprovalBox pending={pending} /> : null}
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
