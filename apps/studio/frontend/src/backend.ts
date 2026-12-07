import type { AgentBackend } from "@surfaces-ui/agent";
import type { DataSource } from "@surfaces-ui/data";
import type { AppDocument } from "@surfaces-ui/spec";

/** What the window needs of whatever is behind it: the Studio process, or the sample project held in the page. */
export interface Backend {
  dataSource: DataSource;
  agent: AgentBackend;
  get(): ProjectState;
  subscribe(listener: (state: ProjectState) => void): () => void;
  restore(version: number): Promise<void>;
  saveNotes(notes: string): Promise<void>;
  setServiceRunning(name: string, running: boolean): Promise<void>;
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
  /** True when nothing is behind the window but rows in the page and a scripted agent. */
  sample: boolean;
}
