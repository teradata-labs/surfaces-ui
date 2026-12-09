import type { AgentBackend } from "@surfaces-ui/agent";
import type { DataSource, Operations, StateStorage } from "@surfaces-ui/data";
import type { AppDocument } from "@surfaces-ui/spec";
import type { Plugin } from "./gen/studio/v1/studio_pb.js";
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
  /** A person's yes to a service's code as they read it. Absent where the code cannot change. */
  approveService?(name: string, digest: string): Promise<void>;
  /** What the project reaches beside its own database; absent in the sample project. */
  connections?: Connections;
  /** The skills, recipes and MCP servers a project carries. Absent where they cannot be changed. */
  plugins?: Plugins;
  /** The project's repeatable work and the toolbox; absent in the sample project. */
  flows?: Flows;
}

/** A connection as the window shows and asks for it. A secret is only ever the name of an environment variable. */
export interface ConnectionInfo {
  name: string;
  kind: string;
  url: string;
  system: string;
  user: string;
  database: string;
  header: string;
  file: string;
  secret: string;
  write: boolean;
  problem: string;
  secretSet: boolean;
  /** An MCP server that is a program on the machine: the program, its arguments, and the names of the variables it is given. */
  command: string;
  args: string[];
  env: string[];
}

export interface Plugins {
  list(): Promise<Plugin[]>;
  /** Copies a plugin or a skill into the project from a folder or from GitHub; resolves with what was done. */
  install(source: string, secret: string): Promise<string>;
  remove(name: string): Promise<void>;
  /** Adds an MCP server the plugin describes to the project's connections. */
  connect(plugin: string, server: string): Promise<string>;
}

export interface Connections {
  list(): Promise<ConnectionInfo[]>;
  /** Tries the connection and keeps it; rejects with the reason when it cannot be reached. */
  add(connection: Omit<ConnectionInfo, "problem" | "secretSet">): Promise<string>;
  remove(name: string): Promise<void>;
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
  /** The code, for a person to read before approving it. */
  files: { path: string; text: string }[];
  /** The names of the environment variables it is given. */
  env: string[];
  digest: string;
  /** True when a person approved exactly this code; nothing else is built or run. */
  approved: boolean;
  approvedBy: string;
  approvedAt: string;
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
