import type { PageDocument, Surface } from "@surfaces-ui/spec";
import type { ChatMessage, ChatThread } from "./thread.js";

/** What kind of thing a reply made: a component the agent drew, or a query it ran. */
export type ChatArtifactKind = "component" | "query";

/**
 * Something a conversation made that is worth finding again: a chart or table an agent drew, or the SQL it ran.
 * It is a pointer into the thread, never a copy: the component is still `thread.surfaces[surfaceId]` and the
 * query is the step's own text, so an artifact can never say something the conversation does not.
 */
export interface ChatArtifact {
  /** Stable within the thread: the reply, the kind, and the surface or step. */
  id: string;
  kind: ChatArtifactKind;
  title: string;
  /** What it holds, in a few words: the components drawn ("Chart, Table"), or the tool that ran the query. */
  detail: string;
  /** The reply it is in. */
  messageId: number;
  /** Who answered: the reply's `generatedBy`. Always shown. */
  generatedBy: string;
  /** What the person asked that led to it. Empty when the reply answered nothing a person typed. */
  asked: string;
  /** For a component: the key into `ChatThread.surfaces`. */
  surfaceId?: string;
  /** For a query: the SQL as the step recorded it. */
  sql?: string;
}

const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);
const said = (message: ChatMessage) =>
  message.parts
    .flatMap((p) => (p.kind === "text" ? [p.text] : []))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

/** A component that holds others is layout, not what a person would name the drawing by. */
const holdsOthers = (component: Record<string, unknown>) => "children" in component || "child" in component;

/** A drawn surface in a few words: its own title when a component has one, and the kinds of component in it. */
export function describeSurface(surface: Surface): { title: string; kinds: string[] } {
  const all = Object.values(surface.components);
  const drawn = all.filter((c) => !holdsOthers(c));
  const kinds = [...new Set((drawn.length > 0 ? drawn : all).map((c) => c.component))];
  const titled = [...all.filter(holdsOthers), ...drawn].find((c) => typeof c.title === "string" && c.title.trim());
  return { title: titled ? String(titled.title).trim() : "", kinds };
}

/** Whether a step's detail is a query a person could read and run again. */
const isQuery = (detail: string) => /^\s*(select|with)\b/i.test(detail);

/**
 * Everything the conversation made, oldest first: each component an agent drew and each query a step ran. A reply
 * still on its way is included as it stands, so the list fills in as the agent works.
 */
export function threadArtifacts(thread: ChatThread): ChatArtifact[] {
  const artifacts: ChatArtifact[] = [];
  let asked = "";
  for (const message of thread.messages) {
    if (message.role === "user") {
      asked = said(message);
      continue;
    }
    const from = { messageId: message.id, generatedBy: message.generatedBy, asked };
    for (const part of message.parts) {
      if (part.kind === "surface") {
        const surface = thread.surfaces[part.surfaceId];
        if (!surface) continue;
        const { title, kinds } = describeSurface(surface);
        artifacts.push({ ...from, id: `${message.id}:component:${part.surfaceId}`, kind: "component", title: title || (asked ? clip(asked, 60) : kinds.join(", ") || "Drawn component"), detail: kinds.slice(0, 4).join(", "), surfaceId: part.surfaceId });
      } else if (part.kind === "steps") {
        for (const step of part.steps) {
          if (step.status !== "done" || !isQuery(step.detail)) continue;
          artifacts.push({ ...from, id: `${message.id}:query:${step.id}`, kind: "query", title: step.title || clip(step.detail.replace(/\s+/g, " ").trim(), 60), detail: step.tool, sql: step.detail.trim() });
        }
      }
    }
  }
  return artifacts;
}

/** How many of each kind there are, for a filter or a count on a button. */
export function artifactCounts(artifacts: ChatArtifact[]): Record<ChatArtifactKind, number> {
  const counts: Record<ChatArtifactKind, number> = { component: 0, query: 0 };
  for (const a of artifacts) counts[a.kind] += 1;
  return counts;
}

/**
 * A drawn component as a page a library can keep: the surface's own components, data and theme, titled as the
 * artifact is and saying what was asked. It is a copy made when a person saves, so the saved page stays as it was
 * while the conversation goes on. Nothing is checked here: validate it against the catalog before keeping it.
 */
export function artifactPage(artifact: ChatArtifact, surface: Surface): PageDocument {
  return {
    id: "",
    title: artifact.title,
    ...(artifact.asked ? { description: `Asked in a conversation: ${artifact.asked}` } : {}),
    catalogId: surface.catalogId,
    ...(surface.a2ui ? { a2ui: surface.a2ui } : {}),
    components: Object.values(surface.components),
    data: surface.data,
    ...(surface.theme ? { theme: { ...surface.theme } } : {}),
  };
}
