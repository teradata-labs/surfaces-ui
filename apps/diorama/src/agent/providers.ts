import Anthropic from "@anthropic-ai/sdk";
import type { AgentBackend } from "@surfaces-ui/agent";
import { anthropicComplete } from "@surfaces-ui/agent-anthropic";
import { openAiCompatibleComplete } from "@surfaces-ui/agent-openai";
import { type PrintChecker, type StoryStore, modelDirector, scriptedDirector } from "./storyAgent.js";

/**
 * Who directs. The scripted director always works. Claude is offered only when the dev server holds a key
 * (`ANTHROPIC_API_KEY` in its environment): the page talks to `/api/anthropic` on the dev server, which adds the key,
 * so no key ever reaches the browser. The desktop app (`desktop/`, Wails) serves the same routes from Go. A local model is
 * offered when the server finds Ollama on this machine, and is reached through `/api/ollama` on the same server.
 */
export interface Provider {
  id: string;
  label: string;
  description: string;
}

export const SCRIPTED: Provider = { id: "scripted", label: "Scripted director", description: "No model: reads your prompt's words. Always available." };

export async function findProviders(): Promise<Provider[]> {
  const found: Provider[] = [SCRIPTED];
  // A static site has no server to ask.
  if (import.meta.env.VITE_DIORAMA_STATIC === "true") return found;
  try {
    const r = await fetch("/api/diorama/agents");
    if (r.ok) {
      const body = (await r.json()) as { claude?: { model: string }; ollama?: string[]; keyFile?: string; desktop?: boolean };
      if (!body.claude && body.keyFile) found[0] = { ...SCRIPTED, description: `${SCRIPTED.description} To direct with Claude, put ANTHROPIC_API_KEY=… in ${body.keyFile} and open Diorama again.` };
      if (body.claude) found.push({ id: `claude:${body.claude.model}`, label: "Claude", description: `${body.claude.model}, with the key kept by ${body.desktop ? "the desktop app" : "this dev server"}` });
      // The dev server asks Ollama, so a machine without it logs no failed request in the page.
      for (const name of body.ollama ?? []) found.push({ id: `ollama:${name}`, label: name, description: "A local model on Ollama" });
    }
  } catch {
    // No dev server (a static build): only what runs in the page.
  }
  return found;
}

export function directorFor(provider: string, store: StoryStore, checkPrint?: PrintChecker): AgentBackend {
  if (provider.startsWith("claude:")) {
    const client = new Anthropic({ baseURL: `${location.origin}/api/anthropic`, apiKey: "added-by-the-dev-server", dangerouslyAllowBrowser: true });
    return modelDirector({ complete: anthropicComplete({ client, model: provider.slice(7), effort: "medium" }), store, ...(checkPrint ? { checkPrint } : {}), generatedBy: provider.slice(7) });
  }
  if (provider.startsWith("ollama:")) {
    const model = provider.slice(7);
    return modelDirector({ complete: openAiCompatibleComplete({ baseUrl: `${location.origin}/api/ollama/v1`, model }), store, ...(checkPrint ? { checkPrint } : {}), generatedBy: `${model} on Ollama` });
  }
  return scriptedDirector(store);
}
