import { ThemeProvider } from "@surfaces-ui/components";
import { type FormEvent, useEffect, useState } from "react";
import { Studio } from "./Studio.js";
import type { Backend } from "./backend.js";
import type { GetSetupResponse, Project } from "./gen/studio/v1/studio_pb.js";
import { type StudioClient, connectStudio, liveBackend } from "./live.js";
import { sampleBackend } from "./sample.js";

/** Where the Studio process is: the page's own address, or `VITE_STUDIO_URL` while the window is served by Vite. */
const base = (import.meta.env.VITE_STUDIO_URL as string | undefined) ?? location.origin;

type Found = { kind: "looking" } | { kind: "sample"; backend: Backend } | { kind: "live"; client: StudioClient; setup: GetSetupResponse };

/** The window: the projects of a running Studio process, or the sample project when there is none. */
export function App() {
  const [found, setFound] = useState<Found>({ kind: "looking" });
  useEffect(() => {
    void connectStudio(base).then((studio) => setFound(studio ? { kind: "live", ...studio } : { kind: "sample", backend: sampleBackend() }));
  }, []);
  if (found.kind === "looking") return null;
  if (found.kind === "sample") return <Studio backend={found.backend} />;
  return <Live client={found.client} setup={found.setup} />;
}

function Live({ client, setup }: { client: StudioClient; setup: GetSetupResponse }) {
  const [projects, setProjects] = useState<Project[]>();
  const [open, setOpen] = useState<{ id: string; backend: Backend & { close(): void } }>();
  // A project that was handed over is the only one its process serves: the window opens straight into it.
  const single = setup.projectId;
  const [wanted, setWanted] = useState(() => single || (new URLSearchParams(location.search).get("project") ?? ""));
  const [handing, setHanding] = useState("");
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void client.listProjects({}).then((list) => setProjects(list.projects));
  }, [client, wanted]);

  useEffect(() => {
    const url = new URL(location.href);
    if (wanted && !single) url.searchParams.set("project", wanted);
    else url.searchParams.delete("project");
    history.replaceState(null, "", url);
    if (!wanted || !projects) {
      setOpen(undefined);
      return;
    }
    const project = projects.find((p) => p.id === wanted);
    if (!project) {
      if (!single) setWanted("");
      return;
    }
    let closed = false;
    let backend: (Backend & { close(): void }) | undefined;
    void liveBackend(base, client, setup, project).then(
      (made) => {
        backend = made;
        if (closed) made.close();
        else setOpen({ id: project.id, backend: made });
      },
      (error) => setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      closed = true;
      backend?.close();
    };
  }, [wanted, projects === undefined, client, setup]);

  if (open && open.id === wanted) return <Studio key={open.id} backend={open.backend} {...(single ? {} : { onLeave: () => setWanted("") })} />;
  if (single)
    return (
      <ThemeProvider>
        <main className="studio-projects">
          <h1>Loom Studio</h1>
          {problem ? (
            <p role="alert" className="studio-error">
              {problem}
            </p>
          ) : (
            <p role="status" className="studio-hint">
              Opening the project.
            </p>
          )}
        </main>
      </ThemeProvider>
    );

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProblem("");
    try {
      const made = await client.createProject({ title: String(form.get("title") ?? ""), description: String(form.get("description") ?? "") });
      setProjects(undefined);
      setWanted(made.project!.id);
      setProjects((await client.listProjects({})).projects);
    } catch (error) {
      setProblem(error instanceof Error ? error.message.replace(/^\[[a-z_]+\]\s*/i, "") : String(error));
    }
  }

  return (
    <ThemeProvider>
      <main className="studio-projects">
        <h1>Loom Studio</h1>
        <p className="studio-hint">
          {setup.workspace ? (
            <>
              Projects are kept in <code>{setup.workspace}</code>. Each
            </>
          ) : (
            "Each project"
          )}{" "}
          is a folder that holds the app, its database and its notes.
        </p>
        {setup.loomProblem && (
          <p role="status" className="studio-notice">
            {setup.loomProblem}
          </p>
        )}
        {!setup.runOnly && (
          <form className="studio-new" onSubmit={create}>
            <h2>New project</h2>
            <label>
              What is it called?
              <input name="title" required maxLength={80} autoComplete="off" />
            </label>
            <label>
              What is it for? <span className="studio-hint">Optional. The agent reads this.</span>
              <input name="description" maxLength={300} autoComplete="off" />
            </label>
            <button type="submit" className="sf-button" data-variant="primary">
              Create project
            </button>
            {problem && (
              <p role="alert" className="studio-error">
                {problem}
              </p>
            )}
          </form>
        )}
        <h2>Projects</h2>
        {projects === undefined ? null : projects.length === 0 ? (
          <p className="studio-hint">There are no projects yet.</p>
        ) : (
          <ul className="studio-cards">
            {projects.map((p) => (
              <li key={p.id} className="studio-card">
                <div className="studio-card-head">
                  <h3>{p.title}</h3>
                  <span className="studio-tag">Version {p.appVersion || 1}</span>
                  <button type="button" className="sf-button" onClick={() => setWanted(p.id)}>
                    Open<span className="studio-sr"> {p.title}</span>
                  </button>
                  {!setup.runOnly && (
                    <button type="button" className="sf-button" aria-expanded={handing === p.id} onClick={() => setHanding(handing === p.id ? "" : p.id)}>
                      Hand over<span className="studio-sr"> {p.title}</span>
                    </button>
                  )}
                </div>
                {p.description && <p>{p.description}</p>}
                {handing === p.id && <HandOver client={client} project={p} platform={setup.platform} />}
              </li>
            ))}
          </ul>
        )}
      </main>
    </ThemeProvider>
  );
}

const plain = (error: unknown) => (error instanceof Error ? error.message.replace(/^\[[a-z_]+\]\s*/i, "") : String(error));

/** Writes a project out as a folder that runs on its own, to leave with the people who will use it. */
const TARGETS: { id: string; label: string }[] = [
  { id: "windows/amd64", label: "Windows" },
  { id: "darwin/arm64", label: "Mac (Apple silicon)" },
  { id: "darwin/amd64", label: "Mac (Intel)" },
  { id: "linux/amd64", label: "Linux" },
  { id: "linux/arm64", label: "Linux (ARM)" },
];

function HandOver({ client, project, platform }: { client: StudioClient; project: Project; platform: string }) {
  const [result, setResult] = useState<{ directory: string; files: string[]; notes: string[] }>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProblem("");
    setResult(undefined);
    setBusy(true);
    try {
      const target = String(form.get("target") ?? "");
      setResult(
        await client.exportProject({
          projectId: project.id,
          directory: String(form.get("directory") ?? "").trim(),
          withoutAgent: form.get("agent") === "without",
          single: form.get("shape") === "single",
          target: target === platform ? "" : target,
        }),
      );
    } catch (error) {
      setProblem(plain(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="studio-handover" onSubmit={write}>
      <p className="studio-hint">
        Writes the project so that it runs on its own, away from this Studio: the app, its workflow, database, notes and audit trail, with what serves them. Your conversation with the agent stays here. No password or key is
        written; what is handed over names the environment variables to set where it runs.
      </p>
      <label>
        Folder to write <span className="studio-hint">On this computer. Empty writes beside the workspace.</span>
        <input name="directory" autoComplete="off" />
      </label>
      <fieldset className="studio-choice">
        <legend>What the people who get it can do</legend>
        <label>
          <input type="radio" name="agent" value="with" defaultChecked /> Change it too: the agent comes with it
        </label>
        <label>
          <input type="radio" name="agent" value="without" /> Run the workflow and use the app: no agent
        </label>
      </fieldset>
      <fieldset className="studio-choice">
        <legend>What they get</legend>
        <label>
          <input type="radio" name="shape" value="single" defaultChecked /> One program with the project inside it
        </label>
        <label>
          <input type="radio" name="shape" value="folder" /> A folder: the project, the programs and a start script, for a server or a container
        </label>
      </fieldset>
      <label>
        The kind of computer it will run on
        <select name="target" defaultValue={platform}>
          {TARGETS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
              {t.id === platform ? " (like this one)" : ""}
            </option>
          ))}
        </select>
        <span className="studio-hint">Another kind than this one needs its programs in the folder Studio was started with (--programs).</span>
      </label>
      <button type="submit" className="sf-button" data-variant="primary" disabled={busy}>
        {busy ? "Writing it" : "Hand it over"}
      </button>
      {problem && (
        <p role="alert" className="studio-error">
          {problem}
        </p>
      )}
      {result && (
        <div role="status" className="studio-handed">
          <p>
            Written to <code>{result.directory}</code>
          </p>
          <ul>
            {result.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {result.notes.length > 0 && (
            <>
              <h4>Before you hand it over</h4>
              <ul>
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </form>
  );
}
