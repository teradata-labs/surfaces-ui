import Anthropic from "@anthropic-ai/sdk";
import type { DataSource } from "@surfaces-ui/data";
import type { AppDocument } from "@surfaces-ui/spec";
import { type AppAgentOptions, appAgent } from "../agent.js";
import { type Brief, SOURCE_ID } from "./briefs.js";
import { type Usage, addUsage, costOf, noUsage } from "./pricing.js";

/** One model call inside a run. */
export interface CallRecord {
  /** The model that answered, which differs from the one asked for when the API fell back. */
  model: string;
  stopReason: string | null;
  usage: Usage;
  /** The tools the model called in this reply, in order. */
  tools: string[];
}

/** One `write_app` call and what `validateApp` said about it. */
export interface WriteRecord {
  problems: { path: string; message: string }[];
}

/** Everything measured about one model writing one app from one brief. */
export interface RunRecord {
  id: string;
  label: string;
  brief: string;
  model: string;
  run: number;
  /** True when an app passed `validateApp` and reached `onApp`. */
  kept: boolean;
  writes: WriteRecord[];
  /** `write_app` calls that were refused, so the model had to send the app again. */
  fixRounds: number;
  calls: CallRecord[];
  usage: Usage;
  /** USD at the listed prices; undefined when a call was answered by a model with no listed price. */
  cost: number | undefined;
  seconds: number;
  routes: number;
  components: number;
  /** Component kinds in the kept app, with how many of each. */
  kinds: Record<string, number>;
  /** Errors the agent reported: stopped after its steps, a refusal, a reply cut off, an API error. */
  errors: { code: string; message: string }[];
  /** What the model said to the person at the end. */
  said: string;
}

/** Routes, components and component kinds in an app. */
export function sizeOf(app: AppDocument): { routes: number; components: number; kinds: Record<string, number> } {
  const kinds: Record<string, number> = {};
  let components = 0;
  for (const entry of app.pages) {
    if (!("page" in entry)) continue;
    for (const component of entry.page.components) {
      components++;
      kinds[component.component] = (kinds[component.component] ?? 0) + 1;
    }
  }
  return { routes: app.pages.length, components, kinds };
}

/** The client's `beta.messages.stream`, reporting every finished message: the only place cache reads are told apart. */
function watched(client: Anthropic, onMessage: (message: Anthropic.Beta.Messages.BetaMessage) => void): Anthropic {
  const messages = client.beta.messages;
  const stream = messages.stream.bind(messages);
  messages.stream = ((...args: Parameters<typeof stream>) => {
    const running = stream(...args);
    running.on("finalMessage", onMessage);
    return running;
  }) as typeof messages.stream;
  return client;
}

export interface GenerateOptions extends Pick<AppAgentOptions, "effort" | "maxSteps"> {
  label: string;
  model: string;
  run: number;
  /** A client per run, so each run's calls are counted apart. It reads the key from the environment. */
  client?: Anthropic;
}

/**
 * One run: the brief goes to the recipe's own `appAgent` (the same prompt, tools and adapter a host would use) as
 * one message, and everything it does is counted. Returns the record and the app that was kept, if one was.
 */
export async function generate(brief: Brief, dataSource: DataSource, options: GenerateOptions): Promise<{ record: RunRecord; app?: AppDocument }> {
  const calls: CallRecord[] = [];
  const writes: WriteRecord[] = [];
  const errors: RunRecord["errors"] = [];
  let app: AppDocument | undefined;
  let said = "";
  const client = watched(options.client ?? new Anthropic(), (message) => {
    calls.push({
      model: message.model,
      stopReason: message.stop_reason,
      usage: {
        input: message.usage.input_tokens,
        output: message.usage.output_tokens,
        cacheRead: message.usage.cache_read_input_tokens ?? 0,
        cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
      },
      tools: message.content.flatMap((block) => (block.type === "tool_use" ? [block.name] : [])),
    });
  });
  const agent = appAgent(
    dataSource,
    (kept) => {
      app = kept;
    },
    client,
    { model: options.model, sourceIds: [SOURCE_ID], onCheck: (problems) => writes.push({ problems }), ...(options.effort ? { effort: options.effort } : {}), ...(options.maxSteps ? { maxSteps: options.maxSteps } : {}) },
  );
  const started = Date.now();
  try {
    for await (const event of agent.send({ input: { case: "text", value: brief.text } })) {
      const item = event.event;
      if (item.case === "text") said += item.value.delta;
      else if (item.case === "error") errors.push({ code: item.value.code, message: item.value.message });
    }
  } catch (error) {
    errors.push({ code: "THREW", message: error instanceof Error ? error.message : String(error) });
  }
  const seconds = (Date.now() - started) / 1000;

  let usage: Usage = noUsage();
  let cost: number | undefined = 0;
  for (const call of calls) {
    usage = addUsage(usage, call.usage);
    const one = costOf(call.model, call.usage);
    cost = cost === undefined || one === undefined ? undefined : cost + one;
  }
  const size = app ? sizeOf(app) : { routes: 0, components: 0, kinds: {} };
  const record: RunRecord = {
    id: `${options.label}-${brief.id}-${options.model.replace(/^claude-/, "")}-${options.run}`,
    label: options.label,
    brief: brief.id,
    model: options.model,
    run: options.run,
    kept: app !== undefined,
    writes,
    fixRounds: writes.filter((w) => w.problems.length > 0).length,
    calls,
    usage,
    cost,
    seconds,
    ...size,
    errors,
    said: said.trim(),
  };
  return { record, ...(app ? { app } : {}) };
}
