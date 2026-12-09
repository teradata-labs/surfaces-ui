import { DataGrid, StepFlow, type FlowStatus } from "@surfaces-ui/components";
import { type FormEvent, useId, useState, useSyncExternalStore } from "react";
import type { Backend, FlowState, Flows } from "./backend.js";
import { GateWhen, ImportMode, ParameterKind, type Run, RunState, type Step, type StepRun, type Trigger } from "./gen/studio/v1/workflow_pb.js";

const when = (iso: string) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

const STATE_WORDS: Record<RunState, string> = {
  [RunState.UNSPECIFIED]: "",
  [RunState.PENDING]: "Not started",
  [RunState.RUNNING]: "Running",
  [RunState.WAITING]: "Waiting for a person",
  [RunState.DONE]: "Done",
  [RunState.FAILED]: "Failed",
  [RunState.CANCELLED]: "Cancelled",
  [RunState.REFUSED]: "Refused",
  [RunState.SKIPPED]: "Skipped",
};

const FLOW: Record<RunState, FlowStatus> = {
  [RunState.UNSPECIFIED]: "pending",
  [RunState.PENDING]: "pending",
  [RunState.RUNNING]: "current",
  [RunState.WAITING]: "waiting",
  [RunState.DONE]: "done",
  [RunState.FAILED]: "failed",
  [RunState.CANCELLED]: "skipped",
  [RunState.REFUSED]: "failed",
  [RunState.SKIPPED]: "skipped",
};

const going = (run: Run | undefined) => run !== undefined && (run.state === RunState.RUNNING || run.state === RunState.WAITING || run.state === RunState.PENDING);

function kindOf(step: Step): string {
  switch (step.kind.case) {
    case "import":
      return "Load a file";
    case "sql":
      return step.kind.value.connection ? `Run inside Teradata (${step.kind.value.connection})` : "Change the project's own database";
    case "agent":
      return "Ask the agent";
    case "review":
      return "Stop for a person";
    case "copy":
      return `Send rows to ${step.kind.value.connection}`;
    case "profile":
      return step.kind.value.connection ? `Profile a table in Teradata (${step.kind.value.connection})` : "Profile a table";
    case "compare":
      return "Compare two results";
    case "gate":
      return "Stop when there is nothing to do";
    case "notify":
      return `Send a message to ${step.kind.value.connection}`;
    case "service":
      return `Run the service ${step.kind.value.service}`;
    case "passages":
      return "Read documents into passages";
    case "mcp":
      return `Call ${step.kind.value.tool} of ${step.kind.value.connection}`;
    case "fetch":
      return step.kind.value.sql ? `Bring rows in from Teradata (${step.kind.value.connection})` : "Read from an API";
    default:
      return "";
  }
}

function whatItDoes(step: Step): string {
  switch (step.kind.case) {
    case "import":
      return `${step.kind.value.file} into ${step.kind.value.table}`;
    case "sql":
      return step.kind.value.statements;
    case "agent":
      return step.kind.value.instructions;
    case "review":
      return step.kind.value.question;
    case "fetch":
      return step.kind.value.sql ? `${step.kind.value.sql}\n\ninto ${step.kind.value.table}` : `GET ${step.kind.value.path} from ${step.kind.value.connection}, into ${step.kind.value.table}`;
    case "gate":
      return `The run ends here, as done, when this query has ${step.kind.value.stopWhen === GateWhen.ANY_ROWS ? "any rows" : "no rows"}:\n${step.kind.value.sql}`;
    case "notify":
      return step.kind.value.sql ? `${step.kind.value.message}\n\nwith numbers from:\n${step.kind.value.sql}` : step.kind.value.message;
    case "profile":
      return `Measures every column of ${step.kind.value.table}, into ${step.kind.value.into}`;
    case "compare": {
      const { left, right, keys, into, tolerance } = step.kind.value;
      const side = (s: typeof left) => `${s?.label || "A query"}${s?.connection ? ` (in ${s.connection})` : ""}:\n${s?.sql ?? ""}`;
      return `${side(left)}\n\n${side(right)}\n\nMatched by ${keys.join(", ")}${tolerance ? `, numbers within ${tolerance} counting as the same` : ""}; differences into ${into}`;
    }
    case "copy":
      return `${step.kind.value.sql}\n\ninto ${step.kind.value.table} in ${step.kind.value.connection}`;
    case "passages": {
      const { files, table, mode, chars, overlap } = step.kind.value;
      return `Reads ${files ? `the documents named ${files}` : "every document"} in the imports folder${mode === ImportMode.APPEND ? " that has not been read yet" : ""}, and loads the text into ${table} in passages of at most ${chars || 1200} characters, each repeating ${overlap || 150} of the one before`;
    }
    case "mcp": {
      const { connection, tool, arguments: args, table } = step.kind.value;
      return `Calls the tool ${tool} of the MCP server ${connection}${args ? ` with:\n${args}\n\n` : ". "}${table ? `What it answers is loaded into ${table}. ` : ""}A person approves it, unless the server marks the tool as only reading.`;
    }
    case "service": {
      const { service, path, sql, table } = step.kind.value;
      return `${sql ? `Sends the rows of:\n${sql}\n\nto` : "Calls"} the project's service ${service} at ${path || "/run"}${table ? `, and loads what it answers into ${table}` : ""}`;
    }
    default:
      return "";
  }
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** What a trigger does, in a sentence. */
export function triggerWords(trigger: Trigger): string {
  if (trigger.kind.case === "schedule") {
    const { everyMinutes, at, weekdays } = trigger.kind.value;
    if (everyMinutes > 0) return everyMinutes === 1 ? "Every minute" : `Every ${everyMinutes} minutes`;
    const days = weekdays.length === 0 || weekdays.length === 7 ? "every day" : `on ${[...weekdays].sort().map((d) => DAYS[d]).join(", ")}`;
    return `At ${at} ${days}`;
  }
  if (trigger.kind.case === "file") {
    const { pattern } = trigger.kind.value;
    return pattern ? `When a new file named like ${pattern} is put in the imports folder` : "When a new file is put in the imports folder";
  }
  return "";
}

function useFlows(flows: Flows): FlowState {
  return useSyncExternalStore(flows.subscribe, flows.get);
}

function NoFlows({ what }: { what: string }) {
  return (
    <div className="studio-work">
      <div className="studio-main">
        <h2>{what}</h2>
        <p className="studio-hint">The sample project is held in this page and has none. Start Studio with a workspace to use it.</p>
      </div>
    </div>
  );
}

export function WorkflowArea({ backend, dataEpoch }: { backend: Backend; dataEpoch: number }) {
  if (!backend.flows) return <NoFlows what="Workflow" />;
  return <WorkflowBody flows={backend.flows} dataEpoch={dataEpoch} />;
}

function WorkflowBody({ flows, dataEpoch }: { flows: Flows; dataEpoch: number }) {
  const state = useFlows(flows);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<number | undefined>();
  const { workflow, runs } = state;
  const latest = runs[0];
  const shown = runs.find((r) => r.number === open) ?? latest;
  const attempt = (work: Promise<void>) => {
    setProblem("");
    work.catch((error: unknown) => setProblem(error instanceof Error ? error.message.replace(/^\[\w+\] /, "") : String(error)));
  };

  if (workflow.steps.length === 0) {
    return (
      <div className="studio-work">
        <div className="studio-main">
          <h2>Workflow</h2>
          <p className="studio-hint">
            This project has no workflow yet. Tell the agent in Build what arrives, what should happen to it and who checks it, or start from a recipe in the Toolbox.
          </p>
        </div>
      </div>
    );
  }

  const start = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === "string" && value !== "") values[name] = value;
    attempt(flows.start(values));
  };

  return (
    <div className="studio-work studio-flow">
      <div className="studio-main">
        <h2>{workflow.title || "Workflow"}</h2>
        {workflow.description && <p className="studio-hint">{workflow.description}</p>}
        <ol className="studio-steps">
          {workflow.steps.map((step) => (
            <li key={step.id} className="studio-card">
              <div className="studio-card-head">
                <h3>{step.title}</h3>
                <span className="studio-tag">{kindOf(step)}</span>
                {(step.approval || step.kind.case === "review" || step.kind.case === "copy" || (step.kind.case === "sql" && step.kind.value.connection !== "")) && <span className="studio-status">A person approves</span>}
              </div>
              {step.detail && <p>{step.detail}</p>}
              <details>
                <summary>What it does</summary>
                <pre>{whatItDoes(step)}</pre>
              </details>
            </li>
          ))}
        </ol>
        <form className="studio-run" onSubmit={start}>
          {workflow.parameters.map((p) => (
            <label key={p.name}>
              <span>
                {p.label || p.name}
                {p.kind === ParameterKind.FILE ? " (a file in the imports folder)" : ""}
              </span>
              <input name={p.name} required={p.required && !p.defaultValue} placeholder={p.defaultValue} inputMode={p.kind === ParameterKind.NUMBER ? "decimal" : undefined} autoComplete="off" />
            </label>
          ))}
          <button type="submit" className="sf-button" data-variant="primary" disabled={going(latest)}>
            Run
          </button>
          <span className="studio-hint">
            Version {workflow.version}
            {going(latest) ? ` · run ${latest?.number} is going` : ""}
          </span>
        </form>
        {problem && (
          <p role="alert" className="studio-problem">
            {problem}
          </p>
        )}

        {workflow.alerts && (workflow.alerts.waiting || workflow.alerts.failed) && (
          <p className="studio-hint">
            Sends a message to {workflow.alerts.connection} when a run {[workflow.alerts.waiting && "waits for a person", workflow.alerts.failed && "fails"].filter(Boolean).join(" or ")}.
          </p>
        )}

        {workflow.triggers.length > 0 && (
          <section aria-label="Triggers">
            <h2>Starts by itself</h2>
            <p className="studio-hint">A trigger starts a run without anyone pressing Run, while Studio is running on this computer. A step that needs a person still waits for one.</p>
            <ul className="studio-list">
              {workflow.triggers.map((t) => (
                <li key={t.id} className="studio-card">
                  <div className="studio-card-head">
                    <h3>{triggerWords(t)}</h3>
                    <span className="studio-status" data-running={t.enabled}>
                      {t.enabled ? "On" : "Off"}
                    </span>
                    <button type="button" className="sf-button" aria-pressed={t.enabled} onClick={() => attempt(flows.setTrigger(t.id, !t.enabled))}>
                      {t.enabled ? "Turn off" : "Turn on"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {shown && <RunCard key={shown.number} run={shown} flows={flows} dataEpoch={dataEpoch} attempt={attempt} />}

        <h2>Audit trail</h2>
        <p className="studio-hint">Everything done in this project, by whom and when. It holds counts and names, never the values of rows.</p>
        <div className="studio-scroll">
          <table className="studio-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">To</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {state.audit.map((e, i) => (
                <tr key={`${e.at}${i}`}>
                  <td>
                    <time dateTime={e.at}>{when(e.at)}</time>
                  </td>
                  <td>{e.actor}</td>
                  <td>{e.action}</td>
                  <td>{e.subject}</td>
                  <td title={e.digest || undefined}>{e.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <aside className="studio-side" aria-label="Runs">
        <h2>Runs</h2>
        {runs.length === 0 && <p className="studio-hint">Not run yet.</p>}
        <ul className="studio-list">
          {runs.map((r) => (
            <li key={r.number}>
              <button type="button" className="studio-pick" aria-current={shown?.number === r.number ? "true" : undefined} onClick={() => setOpen(r.number)}>
                <strong>Run {r.number}</strong>
                <span>{STATE_WORDS[r.state]}</span>
                <span>
                  {r.startedBy} · <time dateTime={r.startedAt}>{when(r.startedAt)}</time>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function RunCard({ run, flows, dataEpoch, attempt }: { run: Run; flows: Flows; dataEpoch: number; attempt: (work: Promise<void>) => void }) {
  const waiting = run.steps.find((s) => s.state === RunState.WAITING);
  return (
    <section className="studio-card studio-runcard" aria-label={`Run ${run.number}`}>
      <div className="studio-card-head">
        <h3>Run {run.number}</h3>
        <span className="studio-status" data-running={going(run)}>
          {STATE_WORDS[run.state]}
        </span>
        <span className="studio-hint">
          Started by {run.startedBy}, <time dateTime={run.startedAt}>{when(run.startedAt)}</time> · {run.once ? `one-off: ${run.once}` : `workflow version ${run.workflowVersion}`}
        </span>
        {going(run) && (
          <button type="button" className="sf-button" onClick={() => attempt(flows.cancel(run.number))}>
            Cancel run
          </button>
        )}
      </div>
      <StepFlow
        label={`Steps of run ${run.number}`}
        steps={run.steps.map((s) => ({ id: s.stepId, title: s.title, status: FLOW[s.state], detail: s.error || s.summary || (s.state === RunState.WAITING ? s.ask?.question : undefined) }))}
      />
      {waiting?.ask && <Ask run={run} step={waiting} flows={flows} dataEpoch={dataEpoch} attempt={attempt} />}
      <dl className="studio-who">
        {run.steps
          .filter((s) => s.doneBy || s.answeredBy)
          .map((s) => (
            <div key={s.stepId}>
              <dt>{s.title}</dt>
              <dd>
                {s.doneBy && `Done by ${s.doneBy}`}
                {s.answeredBy && `${s.doneBy ? " · " : ""}${s.state === RunState.REFUSED ? "Refused" : "Approved"} by ${s.answeredBy}${s.reason ? `: ${s.reason}` : ""}`}
                {s.agentSession && ` · agent session ${s.agentSession}`}
              </dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

function Ask({ run, step, flows, dataEpoch, attempt }: { run: Run; step: StepRun; flows: Flows; dataEpoch: number; attempt: (work: Promise<void>) => void }) {
  const ask = step.ask;
  const [reason, setReason] = useState("");
  const id = useId();
  if (!ask) return null;
  const isQuery = /^\s*(select|with)\b/i.test(ask.sql);
  const answer = (approve: boolean) => attempt(flows.answer(run.number, step.stepId, ask.digest, approve, reason));
  return (
    <div className="studio-ask" role="group" aria-labelledby={`${id}q`}>
      <h4 id={`${id}q`}>{ask.question}</h4>
      {ask.detail && <pre>{ask.detail}</pre>}
      {ask.sql && isQuery && <DataGrid key={`${ask.digest}${dataEpoch}`} sourceId="app" sql={ask.sql} height={260} />}
      {ask.sql && !isQuery && <pre>{ask.sql}</pre>}
      <label htmlFor={`${id}r`}>Reason (kept in the audit trail)</label>
      <input id={`${id}r`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoComplete="off" />
      <div className="studio-ask-actions">
        <button type="button" className="sf-button" data-variant="primary" onClick={() => answer(true)}>
          Approve and go on
        </button>
        <button type="button" className="sf-button" onClick={() => answer(false)}>
          Refuse and stop the run
        </button>
      </div>
    </div>
  );
}

export function ToolboxArea({ backend }: { backend: Backend }) {
  if (!backend.flows) return <NoFlows what="Toolbox" />;
  return <ToolboxBody flows={backend.flows} />;
}

function ToolboxBody({ flows }: { flows: Flows }) {
  const state = useFlows(flows);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  const names = new Map(state.ingredients.map((i) => [i.id, i.title]));
  // Recipes arrive in the order of their jobs; each job is a heading.
  const jobs: [string, FlowState["recipes"]][] = [];
  for (const r of state.recipes) {
    const job = r.job || "Kept from your projects";
    const last = jobs[jobs.length - 1];
    if (last && last[0] === job) last[1].push(r);
    else jobs.push([job, [r]]);
  }
  const attempt = (work: Promise<void>, done: string) => {
    setProblem("");
    setSaid("");
    work.then(() => setSaid(done)).catch((error: unknown) => setProblem(error instanceof Error ? error.message.replace(/^\[\w+\] /, "") : String(error)));
  };
  const keep = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const id = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
    attempt(flows.keepAsRecipe(id, title, String(form.get("problem") ?? "")), `Kept as the recipe "${title}".`);
  };
  return (
    <div className="studio-work studio-toolbox">
      <div className="studio-main">
        <h2>Recipes</h2>
        <p className="studio-hint">Known ways to close a kind of gap. Using one puts its tables, workflow and notes into this project; the agent then fits them to the customer's own data.</p>
        {jobs.map(([job, recipes]) => (
          <section key={job} aria-label={job} className="studio-job">
            <h3 className="studio-job-name">{job}</h3>
            <ul className="studio-list">
              {recipes.map((r) => (
                <li key={r.id} className="studio-card">
                  <div className="studio-card-head">
                    <h4>{r.title}</h4>
                    <span className="studio-tag">{r.plugin ? `From the plugin ${r.plugin}` : r.savedHere ? "Kept here" : "Came with Studio"}</span>
                    <button type="button" className="sf-button" onClick={() => attempt(flows.applyRecipe(r.id), `"${r.title}" is in this project. Open Workflow to see it.`)}>
                      Use in this project
                    </button>
                  </div>
                  <p>{r.problem}</p>
                  <p className="studio-hint">Uses: {r.ingredients.map((i) => names.get(i) ?? i).join(", ")}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {said && <p role="status">{said}</p>}
        {problem && (
          <p role="alert" className="studio-problem">
            {problem}
          </p>
        )}
        <h2>Keep this project as a recipe</h2>
        <p className="studio-hint">Keeps its workflow, notes, app and empty tables for the next project of its kind. No rows are kept. Read the notes and the workflow first: they should name no customer.</p>
        <form className="studio-run" onSubmit={keep}>
          <label>
            <span>Title</span>
            <input name="title" required maxLength={80} autoComplete="off" />
          </label>
          <label>
            <span>The problem it is for</span>
            <input name="problem" maxLength={300} autoComplete="off" />
          </label>
          <button type="submit" className="sf-button" disabled={state.workflow.steps.length === 0}>
            Keep as a recipe
          </button>
        </form>
      </div>
      <aside className="studio-side" aria-label="Ingredients">
        <h2>Ingredients</h2>
        <p className="studio-hint">The kinds of step a workflow is made of.</p>
        <ul className="studio-list">
          {state.ingredients.map((i) => (
            <li key={i.id} className="studio-card">
              <h3>{i.title}</h3>
              <p>{i.description}</p>
              <p className="studio-hint">Reach for it when: {i.useFor}</p>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
