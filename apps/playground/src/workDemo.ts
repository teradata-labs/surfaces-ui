import { type AgentBackend, type AgentEvent, agentEvent } from "@surfaces-ui/agent";
import type { SpeechAdapter } from "@surfaces-ui/chat";
import { PlanItemStatus, StepAction, StepKind, StepStatus } from "@surfaces-ui/proto";
import { A2UI_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import type { DataFocus } from "./focus.js";

/** Who answers on the Work page. It says it is a script. */
export const WORK_ANSWERED_BY = "Scripted demo (not a model)";

type StepInit = Parameters<typeof agentEvent.step>[0];
type PlanItem = { id: string; title: string; status: PlanItemStatus; note?: string };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A stand-in agent for the Work page. It is not a model: whatever is asked, it plays one turn that shows the work a
 * real agent does in the thread: a plan that moves, tasks with the tool calls inside them, checks with a verdict
 * each, one that fails and can be retried, work that runs in the background with progress, and a chart at the end
 * drawn over the page's data. A retry (`SendRequest.control`) reruns the failed check.
 */
export function workAgent(focus: DataFocus, pace = 1): AgentBackend {
  const { sourceId, measure, breakdown } = focus;
  const label = measure.label.toLowerCase();
  const table = /\bFROM\s+"?([A-Za-z_][\w.]*)/i.exec(breakdown.sql)?.[1] ?? sourceId;
  let turn = 0;

  const plan = (items: PlanItem[]) => agentEvent.plan({ id: "plan", title: `Why ${label} changed`, items });
  const planAt = (stage: number): AgentEvent => {
    const titles = ["Look at the data", "Test likely causes", "Draw the answer"];
    return plan(titles.map((title, i) => ({ id: `p${i + 1}`, title, status: i < stage ? PlanItemStatus.DONE : i === stage ? PlanItemStatus.IN_PROGRESS : PlanItemStatus.PENDING })));
  };
  const step = (value: StepInit) => agentEvent.step(value);

  async function* first(): AsyncGenerator<AgentEvent | number> {
    yield planAt(0);
    yield agentEvent.text("I'll look at the data, test a few likely causes at once, then draw what I find.\n\n");
    yield step({ id: "look", title: "Look at the data", kind: StepKind.TASK, status: StepStatus.RUNNING, planItemId: "p1" });
    yield step({ id: "look.list", parentId: "look", title: "List the tables", kind: StepKind.TOOL, tool: "list_tables", status: StepStatus.RUNNING, input: { sourceId } });
    yield 500;
    yield step({ id: "look.list", parentId: "look", title: "List the tables", kind: StepKind.TOOL, tool: "list_tables", status: StepStatus.DONE, durationMs: 420n, result: { summary: `Found the tables in ${sourceId}`, rowCount: 6n } });
    yield step({ id: "look.describe", parentId: "look", title: `Describe ${table}`, kind: StepKind.TOOL, tool: "describe_table", status: StepStatus.RUNNING, input: { table } });
    yield 500;
    yield step({ id: "look.describe", parentId: "look", title: `Describe ${table}`, kind: StepKind.TOOL, tool: "describe_table", status: StepStatus.DONE, durationMs: 380n, result: { summary: "Names and types only, never values" } });
    yield step({ id: "look", title: "Look at the data", kind: StepKind.TASK, status: StepStatus.DONE, planItemId: "p1", durationMs: 1100n });
    yield planAt(1);

    yield step({ id: "test", title: "Test three causes", kind: StepKind.TASK, status: StepStatus.RUNNING, planItemId: "p2", saidBefore: "Testing three possible causes side by side." });
    yield step({ id: "refresh", title: "Refresh the daily summary", kind: StepKind.TOOL, tool: "run_pipeline", status: StepStatus.RUNNING, background: true, progress: { fraction: 0.1, note: "1 of 10 days" } });
    const checks = [
      { id: "test.orders", title: "Fewer orders", agent: "Analyst" },
      { id: "test.basket", title: "Smaller baskets", agent: "Analyst" },
      { id: "test.price", title: "Price changes", agent: "Pricing" },
    ];
    for (const c of checks) yield step({ ...c, parentId: "test", kind: StepKind.CHECK, tool: "run_query", status: StepStatus.PREPARING });
    yield 400;
    for (const c of checks) yield step({ ...c, parentId: "test", kind: StepKind.CHECK, tool: "run_query", status: StepStatus.RUNNING, input: { sql: breakdown.sql } });
    yield step({ id: "refresh", title: "Refresh the daily summary", kind: StepKind.TOOL, tool: "run_pipeline", status: StepStatus.RUNNING, background: true, progress: { fraction: 0.4, note: "4 of 10 days" } });
    yield 700;
    yield step({ ...checks[0]!, parentId: "test", kind: StepKind.CHECK, tool: "run_query", status: StepStatus.DONE, durationMs: 1300n, verdict: { outcome: "confirmed", reason: "Order count fell in the same weeks", share: 0.6 }, detail: breakdown.sql, reveal: true });
    yield 400;
    yield step({ ...checks[1]!, parentId: "test", kind: StepKind.CHECK, tool: "run_query", status: StepStatus.DONE, durationMs: 1700n, verdict: { outcome: "partial", reason: "Baskets shrank a little, in two regions", share: 0.25 } });
    yield step({ id: "refresh", title: "Refresh the daily summary", kind: StepKind.TOOL, tool: "run_pipeline", status: StepStatus.RUNNING, background: true, progress: { fraction: 0.7, note: "7 of 10 days" } });
    yield 400;
    yield step({ ...checks[2]!, parentId: "test", kind: StepKind.CHECK, tool: "run_query", status: StepStatus.FAILED, durationMs: 30000n, retryable: true, detail: "The query timed out after 30 seconds." });
    yield step({ id: "test", title: "Test three causes", kind: StepKind.TASK, status: StepStatus.DONE, planItemId: "p2", durationMs: 2600n });
    yield planAt(2);

    yield step({ id: "draw", title: "Draw the answer", kind: StepKind.TOOL, tool: "draw_surface", status: StepStatus.RUNNING, planItemId: "p3" });
    yield step({ id: "refresh", title: "Refresh the daily summary", kind: StepKind.TOOL, tool: "run_pipeline", status: StepStatus.RUNNING, background: true, progress: { fraction: 0.9, note: "9 of 10 days" } });
    yield 500;
    yield agentEvent.surface({ version: A2UI_VERSION, createSurface: { surfaceId: "answer", catalogId: analyticsCatalog.id } });
    yield agentEvent.surface({
      version: A2UI_VERSION,
      updateComponents: { surfaceId: "answer", components: [{ id: "root", component: "Chart", sourceId, sql: breakdown.sql, type: "bar", x: breakdown.x, y: breakdown.y, ...(breakdown.yTitle ? { yTitle: breakdown.yTitle } : {}), height: 280 }] } as never,
    });
    yield step({ id: "draw", title: "Draw the answer", kind: StepKind.TOOL, tool: "draw_surface", status: StepStatus.DONE, planItemId: "p3", durationMs: 600n, result: { summary: "A bar chart, sorted", surfaceId: "answer" } });
    yield step({ id: "refresh", title: "Refresh the daily summary", kind: StepKind.TOOL, tool: "run_pipeline", status: StepStatus.DONE, background: true, durationMs: 4200n, result: { summary: "10 days refreshed" } });
    yield planAt(3);
    yield agentEvent.text(
      `Most of the change comes from **fewer orders** (about 60%), and some from **smaller baskets** in two regions. The price check timed out; retry it to finish the picture. The chart shows ${label} by ${breakdown.x.replace(/_/g, " ")}.\n\n_This is a scripted demo: the steps are written, the chart is real and reads this page's data._`,
    );
    yield agentEvent.suggestions(["Break it down by region", "Show orders by week"]);
  }

  async function* retry(stepId: string): AsyncGenerator<AgentEvent | number> {
    const base = { id: stepId, parentId: "test", title: "Price changes", agent: "Pricing", kind: StepKind.CHECK, tool: "run_query" };
    yield step({ ...base, status: StepStatus.PREPARING });
    yield 500;
    yield step({ ...base, status: StepStatus.RUNNING, input: { sql: breakdown.sql } });
    yield 1000;
    yield step({ ...base, status: StepStatus.DONE, durationMs: 1200n, verdict: { outcome: "ruled_out", reason: "Prices held steady over the period", share: 0 } });
    // The conclusion is rewritten in place, not followed by a second one: the chat keeps the earlier words behind "Updated".
    yield agentEvent.textEdit("The price check timed out; retry it to finish the picture.", "Prices held steady, so **price changes are ruled out**: fewer orders is the main cause.", "The price check was run again");
  }

  async function* cancel(stepId: string): AsyncGenerator<AgentEvent | number> {
    yield step({ id: stepId, title: "Cancelled", status: StepStatus.CANCELLED });
  }

  return {
    async *send(request, options) {
      const index = turn++;
      const input = request.input;
      const run =
        input?.case === "control" ? (input.value.action === StepAction.RETRY ? retry(input.value.stepId ?? "") : cancel(input.value.stepId ?? "")) : first();
      for await (const next of run) {
        if (options?.signal?.aborted) {
          yield agentEvent.error("CANCELLED", "Stopped.");
          return;
        }
        if (typeof next === "number") {
          await wait(next * pace);
          continue;
        }
        await wait(120 * pace);
        yield next;
      }
      yield agentEvent.done(`work-${index}`, WORK_ANSWERED_BY);
    },
  };
}

/**
 * A stand-in for any agent harness: it sends only what a plain tool-calling loop sends (our Anthropic and OpenAI tool
 * loop, Loom): each tool call by its tool's name, running then done or failed, with the SQL or error as its detail and
 * how long it took. No parents, kinds, plans, results or verdicts. Each reply is several model turns: words, then the
 * calls the model asked for, then words again, and the second question gets a reply of its own. It is not a model.
 */
export function plainAgent(focus: DataFocus, pace = 1): AgentBackend {
  const { sourceId, measure, breakdown } = focus;
  const label = measure.label.toLowerCase();
  const table = /\bFROM\s+"?([A-Za-z_][\w.]*)/i.exec(breakdown.sql)?.[1] ?? sourceId;
  const by = breakdown.x.replace(/_/g, " ");
  let turn = 0;
  let calls = 0;

  // One tool call as a harness reports it: running (with its SQL or input, as Loom sends it), then done or failed.
  async function* call(tool: string, detail: string, ms: number, error?: string): AsyncGenerator<AgentEvent | number> {
    const id = `call-${++calls}`;
    yield agentEvent.step({ id, title: tool, tool, status: StepStatus.RUNNING, detail });
    yield ms;
    // A timeout may pass, so the harness offers Retry, as our loop and Loom do for such an error.
    yield agentEvent.step({ id, title: tool, tool, status: error ? StepStatus.FAILED : StepStatus.DONE, detail: error ?? "", durationMs: BigInt(ms), ...(error ? { retryable: true } : {}) });
  }
  // Calls the model asked for in one turn run side by side: all start, then each ends.
  async function* together(list: Array<[tool: string, detail: string, ms: number]>): AsyncGenerator<AgentEvent | number> {
    const ids = list.map(() => `call-${++calls}`);
    for (const [i, [tool, detail]] of list.entries()) yield agentEvent.step({ id: ids[i]!, title: tool, tool, status: StepStatus.RUNNING, detail });
    for (const [i, [tool, , ms]] of list.entries()) {
      yield ms / list.length;
      yield agentEvent.step({ id: ids[i]!, title: tool, tool, status: StepStatus.DONE, durationMs: BigInt(ms) });
    }
  }

  async function* why(): AsyncGenerator<AgentEvent | number> {
    yield agentEvent.text("I'll start with what is in the data.\n\n");
    yield* call("list_tables", JSON.stringify({ sourceId }, null, 2), 400);
    yield* call("describe_table", JSON.stringify({ table }, null, 2), 350);
    yield agentEvent.text(`${measure.label} comes from \`${table}\`. Next I'll compare the last two quarters.\n\n`);
    yield* call("run_query", breakdown.sql, 900);
    yield agentEvent.text(`It fell. Let me see whether that is fewer orders or smaller baskets, and check prices.\n\n`);
    yield* together([
      ["run_query", `-- fewer orders?\n${breakdown.sql}`, 1100],
      ["run_query", `-- smaller baskets?\n${breakdown.sql}`, 1300],
    ]);
    yield* call("run_query", `-- price changes?\n${breakdown.sql}`, 1500, "The query timed out after 30 seconds.");
    yield agentEvent.text(
      `Most of the drop is **fewer orders**: the order count fell in the same weeks as ${label}. **Smaller baskets** explain a little more, in two regions. The price check timed out, so prices are not ruled out yet.\n\n_A scripted demo of a plain tool-calling agent that answers in words only: the calls are written; the result under this answer is the last query, run on this page's data._`,
    );
    yield agentEvent.suggestions(["Break it down by region"]);
  }

  // Retry reaches a harness like this as words (`turnText`). The model calls the tool again, under a new id, as models
  // do; the chat draws it as attempt 2 in the failed row. Then it corrects its conclusion in place (`revise_answer`).
  async function* retried(): AsyncGenerator<AgentEvent | number> {
    yield* call("run_query", `-- price changes?\n${breakdown.sql}`, 1200);
    yield agentEvent.textEdit("The price check timed out, so prices are not ruled out yet.", "Prices held steady, so **price changes are ruled out**.", "The price check was run again");
  }

  async function* region(): AsyncGenerator<AgentEvent | number> {
    yield* call("run_query", `-- by region\n${breakdown.sql}`, 800);
    yield agentEvent.text(`Two regions account for most of the drop. The result is under this answer, by ${by}.\n\n_A scripted demo of a plain tool-calling agent._`);
  }

  return {
    async *send(request, options) {
      const index = turn++;
      const run = request.input?.case === "control" ? retried() : index === 0 ? why() : region();
      for await (const next of run) {
        if (options?.signal?.aborted) {
          yield agentEvent.error("CANCELLED", "Stopped.");
          return;
        }
        if (typeof next === "number") {
          await wait(next * pace);
          continue;
        }
        await wait(60 * pace);
        yield next;
      }
      yield agentEvent.done(`plain-${index}`, WORK_ANSWERED_BY);
    },
  };
}

/**
 * A voice for the Work page's Talk demo, so the composer's live state can be seen with no microphone. It hears a
 * fixed question word by word and "reads" a reply by waiting. Its label says so; nothing is heard or sent anywhere.
 */
export function scriptedVoice(lines: string[], pace = 1): SpeechAdapter {
  let heard = 0;
  let speaking: (() => void) | undefined;
  return {
    label: "Scripted voice for this demo: no microphone is used and no audio goes anywhere.",
    supported: () => true,
    listen(handlers) {
      const line = lines[heard++];
      const timers: ReturnType<typeof setTimeout>[] = [];
      if (line) {
        const words = line.split(" ");
        words.forEach((_, i) => timers.push(setTimeout(() => handlers.onPartial(words.slice(0, i + 1).join(" ")), (600 + i * 220) * pace)));
        timers.push(setTimeout(() => handlers.onFinal(line), (600 + words.length * 220) * pace));
      }
      return () => {
        for (const t of timers) clearTimeout(t);
        // A browser reports the end later, never inside stop; do the same.
        setTimeout(() => handlers.onEnd(), 0);
      };
    },
    speak(text) {
      return new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(6000, text.length * 25) * pace);
        speaking = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    },
    cancelSpeech() {
      speaking?.();
      speaking = undefined;
    },
  };
}
