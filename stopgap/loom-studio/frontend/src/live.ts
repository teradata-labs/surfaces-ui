import { type AgentBackend, type SendInit, agentEvent } from "@surfaces-ui/agent";
import { loomAgent } from "@surfaces-ui/agent-loom";
import { connectDataSource, connectOperations } from "@surfaces-ui/client-connect";
import type { DataSource, Operations } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog, appOperationChecks, parseApp, validateApp, validateAppData } from "@surfaces-ui/spec";
import { type Client, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { clone, create } from "@bufbuild/protobuf";
import type { Backend, FlowState, Flows, ProjectState, VersionEntry } from "./backend.js";
import { ToolboxService, WorkflowSchema, WorkflowService } from "./gen/studio/v1/workflow_pb.js";
import { type GetSetupResponse, type Project, StudioService } from "./gen/studio/v1/studio_pb.js";

export type StudioClient = Client<typeof StudioService>;

/** The Studio process at `baseUrl`, or nothing when there is none there. */
export async function connectStudio(baseUrl: string): Promise<{ client: StudioClient; setup: GetSetupResponse } | undefined> {
  const client = createClient(StudioService, createConnectTransport({ baseUrl }));
  try {
    return { client, setup: await client.getSetup({}, { timeoutMs: 1500 }) };
  } catch {
    return undefined;
  }
}

/**
 * Every problem in a document an agent sent: its shape, then its routes, links, bindings and components, and only
 * when those pass, the data: a source that is not there, SQL that fails, a column its query does not have.
 */
export async function appProblems(app: unknown, dataSource: DataSource, operations?: Operations): Promise<{ path: string; message: string }[]> {
  const parsed = parseApp(app);
  if ("problems" in parsed) return parsed.problems;
  // An operation a page runs must be one the project has, with arguments it takes.
  const known = operations ? (await operations.listOperations({})).operations : undefined;
  const problems = validateApp(parsed.app, analyticsCatalog, known ? appOperationChecks(known) : undefined);
  return problems.length > 0 ? problems : (await validateAppData(parsed.app, analyticsCatalog, dataSource)).problems;
}

const author = (value: string): VersionEntry["author"] => (value === "agent" || value === "person" ? value : "studio");

/** An agent that only says why there is no agent. */
function noAgent(reason: string): AgentBackend {
  return {
    async *send() {
      yield agentEvent.error("UNAVAILABLE", reason);
    },
  };
}

/** One project of a running Studio process: its data, its agent and what changes while it is open. */
export async function liveBackend(baseUrl: string, client: StudioClient, setup: GetSetupResponse, project: Project): Promise<Backend & { close(): void }> {
  const id = project.id;
  const dataSource = connectDataSource({ baseUrl: `${baseUrl}/p/${id}` });
  // What a page of the app may change: the project's operations, checked and run by the server.
  const operations = connectOperations({ baseUrl: `${baseUrl}/p/${id}` });
  const listeners = new Set<(state: ProjectState) => void>();
  const [got, versions, changes, context] = await Promise.all([client.getProject({ projectId: id }), client.listAppVersions({ projectId: id }), client.listChanges({ projectId: id }), client.getContext({ projectId: id })]);
  let state: ProjectState = {
    project: { id, title: project.title, description: project.description },
    app: JSON.parse(got.appJson) as AppDocument,
    version: got.project?.appVersion || 1,
    versions: versions.versions.map((v) => ({ version: v.version, savedAt: v.savedAt, note: v.note, author: author(v.author) })),
    changes: changes.changes.map((c) => ({ number: c.number, appliedAt: c.appliedAt, summary: c.summary, sql: c.sql })),
    notes: context.notes,
    services: [],
    dataEpoch: 0,
    sample: false,
  };
  if (state.versions.length === 0) state.versions = [{ version: 1, savedAt: project.createdAt, note: "The empty app", author: "studio" }];
  const set = (next: Partial<ProjectState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };
  const readVersions = async () => {
    const list = await client.listAppVersions({ projectId: id });
    set({ versions: list.versions.map((v) => ({ version: v.version, savedAt: v.savedAt, note: v.note, author: author(v.author) })) });
  };

  // The project's repeatable work. Read again whenever the process says a run or the workflow moved.
  const transport = createConnectTransport({ baseUrl });
  const work = createClient(WorkflowService, transport);
  const box = createClient(ToolboxService, transport);
  const flowListeners = new Set<(state: FlowState) => void>();
  let flow: FlowState = { workflow: create(WorkflowSchema), runs: [], audit: [], ingredients: [], recipes: [] };
  const setFlow = (next: Partial<FlowState>) => {
    flow = { ...flow, ...next };
    for (const listener of flowListeners) listener(flow);
  };
  const readRuns = async () => {
    const [runs, audit] = await Promise.all([work.listRuns({ projectId: id }), work.listAudit({ projectId: id })]);
    setFlow({ runs: runs.runs, audit: audit.entries });
  };
  const readWorkflow = async () => {
    const got = await work.getWorkflow({ projectId: id });
    if (got.workflow) setFlow({ workflow: got.workflow });
  };
  const readToolbox = async () => {
    const [ingredients, recipes] = await Promise.all([box.listIngredients({}), box.listRecipes({ projectId: id })]);
    setFlow({ ingredients: ingredients.ingredients, recipes: recipes.recipes });
  };
  const readServices = async () => {
    const list = (await client.listServices({ projectId: id })).services;
    const logs = await Promise.all(list.map((s) => client.getServiceLog({ projectId: id, name: s.name }).then((l) => l.lines, () => [] as string[])));
    set({
      services: list.map((s, i) => ({
        name: s.name,
        language: s.language === "python" ? "python" : "go",
        description: s.description,
        running: s.running,
        path: s.path,
        error: s.error,
        log: logs[i] ?? [],
        files: s.files.map((f) => ({ path: f.path, text: f.text })),
        env: s.env,
        digest: s.digest,
        approved: s.approved,
        approvedBy: s.approvedBy,
        approvedAt: s.approvedAt,
      })),
    });
  };
  await Promise.all([readWorkflow(), readRuns(), readToolbox(), readServices()]);
  const flows: Flows = {
    get: () => flow,
    subscribe(listener) {
      flowListeners.add(listener);
      return () => flowListeners.delete(listener);
    },
    async start(parameters) {
      await work.startRun({ projectId: id, parameters });
      await readRuns();
    },
    async answer(run, stepId, digest, approve, reason) {
      await work.answerStep({ projectId: id, number: run, stepId, digest, approve, reason });
      await readRuns();
    },
    async cancel(run) {
      await work.cancelRun({ projectId: id, number: run });
      await readRuns();
    },
    async setTrigger(triggerId, enabled) {
      const next = clone(WorkflowSchema, flow.workflow);
      const trigger = next.triggers.find((t) => t.id === triggerId);
      if (!trigger) throw new Error(`The workflow has no trigger ${triggerId}.`);
      trigger.enabled = enabled;
      const saved = await work.saveWorkflow({ projectId: id, workflow: next, note: `Turned the trigger ${triggerId} ${enabled ? "on" : "off"}` });
      if (saved.workflow) setFlow({ workflow: saved.workflow });
      await readRuns();
    },
    async applyRecipe(recipeId) {
      await box.applyRecipe({ projectId: id, recipeId });
      await Promise.all([readWorkflow(), readRuns()]);
    },
    async keepAsRecipe(recipeId, title, problem) {
      await box.saveRecipe({ projectId: id, id: recipeId, title, problem });
      await Promise.all([readToolbox(), readRuns()]);
    },
  };

  // What happens to the project while it is open. This window also answers the checks: the catalog and its
  // validation are here, so an agent's document is checked by the same code that will draw it.
  const watching = new AbortController();
  void (async () => {
    try {
      for await (const { event } of client.watch({ projectId: id, checks: !setup.runOnly }, { signal: watching.signal })) {
        if (event.case === "appChanged") {
          set({ app: JSON.parse(event.value.appJson) as AppDocument, version: event.value.version });
          void readVersions();
        } else if (event.case === "checkRequested") {
          const checkId = event.value.checkId;
          let problems: { path: string; message: string }[];
          try {
            problems = await appProblems(JSON.parse(event.value.appJson), dataSource, operations);
          } catch (error) {
            problems = [{ path: "/", message: `The app could not be checked: ${error instanceof Error ? error.message : String(error)}` }];
          }
          await client.answerCheck({ projectId: id, checkId, problems });
        } else if (event.case === "dataChanged") {
          const list = await client.listChanges({ projectId: id });
          set({ changes: list.changes.map((c) => ({ number: c.number, appliedAt: c.appliedAt, summary: c.summary, sql: c.sql })), dataEpoch: state.dataEpoch + 1 });
          void readRuns();
        } else if (event.case === "workflowChanged") {
          void readWorkflow();
          void readRuns();
        } else if (event.case === "runChanged") {
          void readRuns();
        } else if (event.case === "serviceChanged") {
          void readServices();
        } else if (event.case === "contextChanged") {
          set({ notes: (await client.getContext({ projectId: id })).notes });
        }
      }
    } catch (error) {
      if (!watching.signal.aborted) console.error("Studio stopped telling this window what changed:", error);
    }
  })();

  // The agent is told which project the conversation is about on every turn, since its tools take the project.
  // A process that asks people to sign in passes calls on to Loom itself, at a path of its own.
  const loomUrl = setup.loomUrl.startsWith("/") ? `${baseUrl}${setup.loomUrl}` : setup.loomUrl;
  const loom = loomUrl ? loomAgent({ baseUrl: loomUrl }) : undefined;
  const agent: AgentBackend = loom
    ? {
        send(request, options) {
          const next: SendInit = { ...request, ...(setup.loomAgentId ? { agentId: setup.loomAgentId } : {}) };
          if (request.input?.case === "text") next.input = { case: "text", value: `Project: ${id}\n\n${request.input.value}` };
          return loom.send(next, options);
        },
      }
    : noAgent(setup.loomProblem || "No agent is set up. Start Studio with a Loom server to build apps by conversation.");

  return {
    dataSource,
    operations,
    ...(setup.runOnly
      ? {}
      : {
          plugins: {
            async list() {
              return (await client.listPlugins({ projectId: id })).plugins;
            },
            async install(source, secret) {
              return (await client.installPlugin({ projectId: id, source, secret })).summary;
            },
            async remove(name) {
              await client.removePlugin({ projectId: id, name });
            },
            async connect(plugin, server) {
              return (await client.connectPluginServer({ projectId: id, plugin, server })).summary;
            },
          },
          connections: {
            async list() {
              return (await client.listConnections({ projectId: id })).connections;
            },
            async add(connection) {
              return (await client.addConnection({ projectId: id, connection })).summary;
            },
            async remove(name) {
              await client.removeConnection({ projectId: id, name });
            },
          },
        }),
    agent,
    flows,
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async restore(version) {
      const old = await client.getAppVersion({ projectId: id, version });
      await client.saveApp({ projectId: id, appJson: old.appJson, note: `Restored version ${version}` });
    },
    conversation: {
      async load() {
        return (await client.getConversation({ projectId: id })).json || null;
      },
      async save(_key, value) {
        await client.saveConversation({ projectId: id, json: value });
      },
    },
    async saveNotes(notes) {
      await client.saveContext({ projectId: id, notes });
      set({ notes });
    },
    async setServiceRunning(name, running) {
      try {
        await client.setServiceRunning({ projectId: id, name, running });
      } finally {
        await readServices();
      }
    },
    ...(setup.runOnly
      ? {}
      : {
          async approveService(name: string, digest: string) {
            await client.approveService({ projectId: id, name, digest });
            await readServices();
          },
        }),
    close() {
      watching.abort();
    },
  };
}
