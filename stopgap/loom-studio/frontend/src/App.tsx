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
  const [wanted, setWanted] = useState(() => new URLSearchParams(location.search).get("project") ?? "");
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void client.listProjects({}).then((list) => setProjects(list.projects));
  }, [client, wanted]);

  useEffect(() => {
    const url = new URL(location.href);
    if (wanted) url.searchParams.set("project", wanted);
    else url.searchParams.delete("project");
    history.replaceState(null, "", url);
    if (!wanted || !projects) {
      setOpen(undefined);
      return;
    }
    const project = projects.find((p) => p.id === wanted);
    if (!project) {
      setWanted("");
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

  if (open && open.id === wanted) return <Studio key={open.id} backend={open.backend} onLeave={() => setWanted("")} />;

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
          Projects are kept in <code>{setup.workspace}</code>. Each is a folder that holds the app, its database and its notes.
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
                </div>
                {p.description && <p>{p.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </main>
    </ThemeProvider>
  );
}
