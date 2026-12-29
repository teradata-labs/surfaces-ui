import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type Usage, callCost, estimateTokens } from "./cost.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";

/** Thrown when a call's reply has not been written yet: its conversation is now in a file, waiting for whoever answers it. */
export class PendingReply extends Error {}

export const fileSlug = (id: string) => id.replace(/[^a-z0-9.~-]+/gi, "_");

/** A conversation as one file a reader can follow: each message under a line naming who said it. */
export function conversationFile(request: ModelRequest): string {
  return request.messages.map((m) => `=====[ ${m.role} ]=====\n${typeof m.content === "string" ? m.content : JSON.stringify(m.content)}`).join("\n\n");
}

/**
 * The file route: a call writes its conversation to `<dir>/<id>.prompt.md` and stops there; once `<dir>/<id>.reply.md`
 * exists the same call returns it. Whatever answers (a person, an agent in another process) writes the reply and, beside
 * it, `<id>.usage.json` with the tokens it measured. Output tokens are the measured ones; input is estimated from the
 * conversation's length with no cache, since the answerer's own context is not the eval's.
 */
export class FileModel implements Model {
  private dir: string;
  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }
  async call(request: ModelRequest): Promise<ModelReply> {
    const base = path.join(this.dir, fileSlug(request.id));
    const prompt = conversationFile(request);
    if (!existsSync(`${base}.reply.md`) || !readFileSync(`${base}.reply.md`, "utf8").trim()) {
      writeFileSync(`${base}.prompt.md`, prompt);
      throw new PendingReply(`${request.id}: waiting for ${base}.reply.md`);
    }
    const text = readFileSync(`${base}.reply.md`, "utf8");
    const measured: { output?: number; seconds?: number } = existsSync(`${base}.usage.json`) ? JSON.parse(readFileSync(`${base}.usage.json`, "utf8")) : {};
    const usage: Usage = { input: estimateTokens(prompt), output: measured.output ?? estimateTokens(text), cacheRead: 0, cacheWrite: 0 };
    const cost = callCost(request.model, usage, null);
    return { text, usage, seconds: measured.seconds ?? 0, answeredBy: request.model, finish: "stop", usd: cost.usd, costSource: cost.source, attempts: 1 };
  }
}
