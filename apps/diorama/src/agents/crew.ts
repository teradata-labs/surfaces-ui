import { StepStatus } from "@surfaces-ui/proto";
import { type AgentBackend, type AgentEvent, type SendInit, agentEvent, scriptedAgent } from "@surfaces-ui/agent";
import { type Recorder, traceAgent, traceService } from "@surfaces-ui/trace";

/**
 * A small crew of agents with a job to do, for watching agents work with nothing to set up. Each agent is a real
 * `AgentBackend` (scripted, no model), traced with `traceAgent`; each service they use is traced with `traceService`;
 * handoffs between agents are recorded as `event`s with `{ from, to, text }`. So the trace is the same kind a real
 * system records, and `readTrace` reads it the same way.
 *
 * The world they work in is `WorldSettings`: what a person can change. Close a service and the agent that needs it
 * gets stuck or works around it; change what the warehouse holds and the brief says so; set the rule for sending, or
 * answer when asked.
 */
export const SERVICES = {
  Warehouse: { label: "Warehouse", what: "the sales database" },
  Forecast: { label: "Forecast", what: "a model that projects next week" },
  Docs: { label: "Docs", what: "where drafts are kept" },
  Mail: { label: "Mail", what: "sends to the sales team" },
} as const;
export type ServiceName = keyof typeof SERVICES;

export const AGENTS = {
  planner: { name: "Mae", role: "plans the work and reports back" },
  researcher: { name: "Scout", role: "fetches the numbers" },
  analyst: { name: "Abacus", role: "reads the trend" },
  writer: { name: "Quill", role: "writes and sends the brief" },
} as const;
export type AgentName = keyof typeof AGENTS;

export interface WorldSettings {
  open: Record<ServiceName, boolean>;
  /** This week's sales against last week, in percent: what the warehouse holds. */
  salesChange: number;
  /** What happens when Quill wants to send: ask the person, or a standing yes or no. */
  sending: "ask" | "allow" | "deny";
  /** A note from the person that every agent reads. */
  note: string;
  /** Milliseconds between things happening, so a person can follow. */
  pace: number;
}

export const DEFAULT_WORLD: WorldSettings = {
  open: { Warehouse: true, Forecast: true, Docs: true, Mail: true },
  salesChange: 12,
  sending: "ask",
  note: "",
  pace: 450,
};

export interface ApprovalAsk {
  id: string;
  agent: AgentName;
  title: string;
  detail: string;
}

export interface CrewRun {
  /** Resolves when the run is over (finished, stuck or stopped). */
  done: Promise<void>;
  stop(): void;
}

export const TASK = "Write this week's sales brief and send it to the sales team.";

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Stopped", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Stopped", "AbortError"));
    }, { once: true });
  });

/** The four services, as plain async functions that answer from the world's settings. */
function services(world: WorldSettings, signal: AbortSignal) {
  const visit = async <T>(name: ServiceName, answer: () => T): Promise<T> => {
    await wait(world.pace * 1.4, signal);
    if (!world.open[name]) throw new Error(`The ${name} is closed`);
    return answer();
  };
  return {
    Warehouse: {
      query: (_q: { table: string; week: string }) => visit("Warehouse", () => ({ regions: 4, rows: 4, changePct: world.salesChange, week: "this week" })),
    },
    Forecast: {
      project: (_q: { changePct: number }) => visit("Forecast", () => ({ nextWeekPct: Math.round(world.salesChange * 0.6 * 10) / 10, confidence: 0.7 })),
    },
    Docs: {
      save: (_q: { title: string; words: number }) => visit("Docs", () => ({ saved: true, version: 1, words: 180 })),
    },
    Mail: {
      send: (_q: { to: string; subject: string }) => visit("Mail", () => ({ sent: true, recipients: 14 })),
    },
  };
}

type Services = ReturnType<typeof services>;

/** Runs the crew once, recording into `recorder`. `ask` is called when Quill wants a person's yes or no. */
export function runCrew(recorder: Recorder, world: WorldSettings, ask: (a: ApprovalAsk) => Promise<{ allow: boolean; reason?: string }>): CrewRun {
  const stopper = new AbortController();
  const signal = stopper.signal;
  const raw = services(world, signal);
  const svc = {
    Warehouse: traceService("Warehouse", raw.Warehouse, recorder),
    Forecast: traceService("Forecast", raw.Forecast, recorder),
    Docs: traceService("Docs", raw.Docs, recorder),
    Mail: traceService("Mail", raw.Mail, recorder),
  } as Services;
  const agents = crewAgents(world, svc);
  const traced = Object.fromEntries(Object.entries(agents).map(([k, a]) => [k, traceAgent(a, recorder)])) as Record<AgentName, AgentBackend>;
  const session = `crew-${Date.now().toString(36)}`;

  /** One turn; returns its reply text and whether it ended in an error or an approval request. */
  const turn = async (agent: AgentName, input: SendInit["input"]) => {
    let text = "";
    let error = "";
    let approval: ApprovalAsk | undefined;
    for await (const e of traced[agent].send({ sessionId: session, agentId: agent, input }, { signal })) {
      const ev = e.event;
      if (ev.case === "text") text += ev.value.delta;
      else if (ev.case === "error") error = ev.value.message;
      else if (ev.case === "approval") approval = { id: ev.value.id, agent, title: ev.value.title, detail: ev.value.detail };
    }
    return { text, error, approval };
  };
  const handoff = async (from: AgentName, to: AgentName, text: string) => {
    await wait(world.pace, signal);
    recorder.record({ kind: "event", name: `handoff: ${AGENTS[from].name} → ${AGENTS[to].name}`, detail: { from, to, text } });
  };
  const say = (text: string): SendInit["input"] => ({ case: "text", value: world.note ? `${text}\nNote from the person: ${world.note}` : text });

  const done = (async () => {
    try {
      const plan = await turn("planner", say(TASK));
      if (plan.error) return;
      await handoff("planner", "researcher", "Get this week's sales by region from the warehouse.");
      const research = await turn("researcher", say("Get this week's sales by region from the warehouse."));
      if (research.error) {
        await handoff("researcher", "planner", `I could not get the numbers: ${research.error}`);
        await turn("planner", say(`Scout could not get the numbers: ${research.error}. Tell the person.`));
        return;
      }
      await handoff("researcher", "analyst", research.text);
      const analysis = await turn("analyst", say(`Read the trend: ${research.text}`));
      await handoff("analyst", "writer", analysis.text);
      const draft = await turn("writer", say(`Write the brief: ${analysis.text}`));
      if (draft.approval) {
        const answer =
          world.sending === "ask"
            ? await ask(draft.approval)
            : { allow: world.sending === "allow", reason: world.sending === "allow" ? "Your standing yes" : "Your standing no" };
        await wait(world.pace, signal);
        const sent = await turn("writer", { case: "approval", value: { id: draft.approval.id, allow: answer.allow, reason: answer.reason ?? "" } });
        await handoff("writer", "planner", sent.text || draft.text);
      } else await handoff("writer", "planner", draft.text);
      await turn("planner", say("Report to the person what the crew did."));
    } catch (e) {
      if ((e as Error).name !== "AbortError") throw e;
    }
  })();
  return { done, stop: () => stopper.abort() };
}

const step = (id: string, title: string, tool: string, status: StepStatus, detail = "") => agentEvent.step({ id, title, tool, status, detail });

/** Each agent's part, as a script over the services. The world is read at each turn, so a change shows on the next run. */
function crewAgents(world: WorldSettings, svc: Services): Record<AgentName, AgentBackend> {
  const pace = world.pace / 3;
  let reported = 0;
  let outcome = "";
  return {
    planner: scriptedAgent(async function* (request) {
      const text = request.input?.case === "text" ? String(request.input.value) : "";
      if (/Report to the person/.test(text)) {
        yield agentEvent.text(outcome || "The crew finished.");
        yield agentEvent.done("crew", "Mae (scripted)");
        return;
      }
      if (/could not get the numbers/.test(text)) {
        yield agentEvent.text(`We are stuck: Scout could not reach the warehouse, so there is no brief this week. Open the warehouse and run us again.`);
        yield agentEvent.done("crew", "Mae (scripted)");
        return;
      }
      reported++;
      yield step("plan", "Split the job", "", StepStatus.DONE, "Scout fetches, Abacus reads the trend, Quill writes and sends.");
      yield agentEvent.text(`Plan: Scout gets the numbers, Abacus reads the trend, Quill writes the brief and sends it.${/Note from the person/.test(text) ? " I have passed on your note." : ""}`);
      yield agentEvent.done("crew", "Mae (scripted)");
    }, pace),

    researcher: scriptedAgent(async function* () {
      yield step("query", "Ask the warehouse", "Warehouse.query", StepStatus.RUNNING);
      try {
        const r = await svc.Warehouse.query({ table: "sales_by_region", week: "this" });
        yield step("query", "Ask the warehouse", "Warehouse.query", StepStatus.DONE, `${r.regions} regions`);
        yield agentEvent.text(`Sales are ${r.changePct >= 0 ? "up" : "down"} ${Math.abs(r.changePct)}% on last week across ${r.regions} regions.`);
        yield agentEvent.done("crew", "Scout (scripted)");
      } catch (e) {
        yield step("query", "Ask the warehouse", "Warehouse.query", StepStatus.FAILED, (e as Error).message);
        yield agentEvent.error("UNAVAILABLE", `${(e as Error).message}: I could not get this week's numbers.`);
      }
    }, pace),

    analyst: scriptedAgent(async function* (request) {
      const text = request.input?.case === "text" ? String(request.input.value) : "";
      const up = /\bup\b/.test(text);
      yield step("forecast", "Project next week", "Forecast.project", StepStatus.RUNNING);
      try {
        const f = await svc.Forecast.project({ changePct: world.salesChange });
        yield step("forecast", "Project next week", "Forecast.project", StepStatus.DONE, `${f.nextWeekPct}%`);
        yield agentEvent.text(`The trend is ${up ? "good" : "worrying"}: next week should be ${f.nextWeekPct >= 0 ? "up" : "down"} about ${Math.abs(f.nextWeekPct)}%.`);
      } catch (e) {
        // It works around a closed forecast instead of stopping.
        yield step("forecast", "Project next week", "Forecast.project", StepStatus.FAILED, (e as Error).message);
        yield agentEvent.text(`The trend is ${up ? "good" : "worrying"}, but the forecast was closed, so I can't say where next week goes.`);
      }
      yield agentEvent.done("crew", "Abacus (scripted)");
    }, pace),

    writer: scriptedAgent(async function* (request) {
      if (request.input?.case === "approval") {
        const a = request.input.value;
        if (!a.allow) {
          outcome = `The brief is written and saved, but not sent: you said no${a.reason ? ` (${a.reason})` : ""}.`;
          yield agentEvent.text("Understood: I have kept it as a draft and sent nothing.");
          yield agentEvent.done("crew", "Quill (scripted)");
          return;
        }
        yield step("send", "Send to the sales team", "Mail.send", StepStatus.RUNNING);
        try {
          const r = await svc.Mail.send({ to: "sales team", subject: "This week's sales" });
          yield step("send", "Send to the sales team", "Mail.send", StepStatus.DONE, `${r.recipients} people`);
          outcome = `Done: the brief is with the sales team (${r.recipients} people). Sales are ${world.salesChange >= 0 ? "up" : "down"} ${Math.abs(world.salesChange)}%.`;
          yield agentEvent.text(`Sent to ${r.recipients} people.`);
          yield agentEvent.done("crew", "Quill (scripted)");
        } catch (e) {
          outcome = `The brief is written, but it could not be sent: ${(e as Error).message}.`;
          yield step("send", "Send to the sales team", "Mail.send", StepStatus.FAILED, (e as Error).message);
          yield agentEvent.error("UNAVAILABLE", `${(e as Error).message}: the brief was not sent.`);
        }
        return;
      }
      const text = request.input?.case === "text" ? String(request.input.value) : "";
      const short = /short|brief|bullet|three/i.test(world.note);
      yield step("write", "Write the brief", "", StepStatus.DONE, short ? "three bullet points, as you asked" : "a page");
      yield step("save", "Save the draft", "Docs.save", StepStatus.RUNNING);
      try {
        await svc.Docs.save({ title: "Weekly sales brief", words: short ? 60 : 180 });
        yield step("save", "Save the draft", "Docs.save", StepStatus.DONE);
      } catch (e) {
        yield step("save", "Save the draft", "Docs.save", StepStatus.FAILED, (e as Error).message);
      }
      yield agentEvent.text(`Draft ready${short ? " (three bullet points)" : ""}: ${text.replace(/^Write the brief:\s*/, "").split("\n")[0]}`);
      yield agentEvent.approval({ id: `send-${reported}`, title: "Send the brief to the sales team (14 people)?", detail: "Quill will email the draft from Docs to the sales team list." });
    }, pace),
  };
}

/** The crew's names by agent id, for `readTrace`. */
export const CREW_NAMES: Record<string, string> = Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [id, a.name]));

/** Every agent's name and role, for panels. */
export const crewNames = (): { id: AgentName; name: string; role: string }[] => (Object.keys(AGENTS) as AgentName[]).map((id) => ({ id, ...AGENTS[id] }));
