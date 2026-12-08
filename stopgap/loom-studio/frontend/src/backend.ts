import type { AgentBackend } from "@surfaces-ui/agent";
import type { DataSource, Operations, StateStorage } from "@surfaces-ui/data";
import type { AppDocument } from "@surfaces-ui/spec";
import type { AuditEntry, Ingredient, Recipe, Run, Workflow } from "./gen/studio/v1/workflow_pb.js";

/** What the window needs of whatever is behind it: the Studio process, or the sample project held in the page. */
export interface Backend {
  dataSource: DataSource;
  /** What a page of the app may change; absent in the sample project, whose pages only read. */
  operations?: Operations;
  agent: AgentBackend;
  /** Where the conversation is kept: with the project, so it is there when the project is opened again. */
  conversation: StateStorage;
  get(): ProjectState;
  subscribe(listener: (state: ProjectState) => void): () => void;
  restore(version: number): Promise<void>;
  saveNotes(notes: string): Promise<void>;
  setServiceRunning(name: string, running: boolean): Promise<void>;
  /** The project's repeatable work and the toolbox; absent in the sample project. */
  flows?: Flows;
}

/** The project's workflow, its runs, its audit trail and the toolbox it is put together from. */
export interface FlowState {
  workflow: Workflow;
  /** Newest first. */
  runs: Run[];
  /** Newest first. */
  audit: AuditEntry[];
  ingredients: Ingredient[];
  recipes: Recipe[];
}

export interface Flows {
  get(): FlowState;
  subscribe(listener: (state: FlowState) => void): () => void;
  start(parameters: Record<string, string>): Promise<void>;
  answer(run: number, stepId: string, digest: string, approve: boolean, reason: string): Promise<void>;
  cancel(run: number): Promise<void>;
  /** Turns one of the workflow's triggers on or off, as a new version of the workflow. */
  setTrigger(id: string, enabled: boolean): Promise<void>;
  applyRecipe(id: string): Promise<void>;
  keepAsRecipe(id: string, title: string, problem: string): Promise<void>;
}

export interface VersionEntry {
  version: number;
  savedAt: string;
  note: string;
  author: "agent" | "person" | "studio";
}

export interface Change {
  number: number;
  appliedAt: string;
  summary: string;
  sql: string;
}

export interface ServiceState {
  name: string;
  language: "go" | "python";
  description: string;
  running: boolean;
  path: string;
  error: string;
  log: string[];
}

export interface ProjectState {
  project: { id: string; title: string; description: string };
  app: AppDocument;
  version: number;
  versions: VersionEntry[];
  changes: Change[];
  notes: string;
  services: ServiceState[];
  /** Goes up each time the project's data changed, so what is drawn from it reads again. */
  dataEpoch: number;
  /** True when nothing is behind the window but rows in the page and a scripted agent. */
  sample: boolean;
}
