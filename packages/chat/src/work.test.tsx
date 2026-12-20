// @vitest-environment jsdom
import { type AgentEvent, agentEvent } from "@surfaces-ui/agent";
import { PlanItemStatus, StepKind, StepStatus } from "@surfaces-ui/proto";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ChatAction, type ChatThread, MessageList, PlanCard, ToolSteps, emptyThread, reduceThread, replyWork, stepQuery } from "./index.js";

afterEach(cleanup);

const play = (actions: ChatAction[], from: ChatThread = emptyThread) => actions.reduce((thread, action) => reduceThread(thread, action, analyticsCatalog), from);
const turn = (question: string, events: AgentEvent[]): ChatAction[] => [{ type: "user", text: question }, { type: "begin" }, ...events.map((event) => ({ type: "event" as const, event })), { type: "end" }];
const parts = (thread: ChatThread, index: number) => thread.messages[index]!.parts;
const steps = (thread: ChatThread, index: number) => parts(thread, index).flatMap((p) => (p.kind === "steps" ? p.steps : []));

describe("work in the thread", () => {
  it("keeps what a step said: its parent, kind, agent, input, result, verdict and progress", () => {
    const thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING, saidBefore: "Testing two causes." }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, agent: "Analyst", status: StepStatus.PREPARING, input: { sql: "SELECT 1" } }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.DONE, durationMs: 900n, verdict: { outcome: "Confirmed", reason: "Orders fell", share: 0.6 }, result: { summary: "12 weeks", rowCount: 12n } }),
        agentEvent.step({ id: "bg", title: "Refresh", status: StepStatus.RUNNING, background: true, progress: { fraction: 0.4, note: "4 of 10" } }),
        agentEvent.done("s", "test script"),
      ]),
    );
    const [task, check, bg] = steps(thread, 1);
    expect(task).toMatchObject({ id: "t", kind: "task", status: "running", saidBefore: "Testing two causes." });
    // An update keeps what it leaves out (the agent, the input) and adds what it brings.
    expect(check).toMatchObject({ parentId: "t", kind: "check", agent: "Analyst", input: { sql: "SELECT 1" }, status: "done", durationMs: 900, verdict: { outcome: "confirmed", reason: "Orders fell", share: 0.6 }, result: { summary: "12 weeks", rowCount: 12 } });
    expect(bg).toMatchObject({ background: true, progress: { fraction: 0.4, note: "4 of 10" } });
    expect(steps(thread, 1)).toHaveLength(3);
  });

  it("replaces the plan in place each time it changes", () => {
    const plan = (status: PlanItemStatus) => agentEvent.plan({ id: "p", title: "Find out why", items: [{ id: "1", title: "Look", status }] });
    const thread = play(turn("Why?", [plan(PlanItemStatus.IN_PROGRESS), agentEvent.text("Looking."), plan(PlanItemStatus.DONE), agentEvent.done("s", "test script")]));
    const plans = parts(thread, 1).filter((p) => p.kind === "plan");
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ plan: { title: "Find out why", items: [{ id: "1", title: "Look", status: "done" }] } });
  });

  it("updates background work in the reply that started it, not the latest one", () => {
    const first = play(turn("Start", [agentEvent.step({ id: "bg", title: "Refresh", status: StepStatus.RUNNING, background: true }), agentEvent.done("s", "test script")]));
    const later = play(turn("Next", [agentEvent.text("Meanwhile."), agentEvent.step({ id: "bg", title: "Refresh", status: StepStatus.DONE, background: true, result: { summary: "Refreshed" } }), agentEvent.done("s", "test script")]), first);
    expect(steps(later, 1)[0]).toMatchObject({ id: "bg", status: "done", result: { summary: "Refreshed" } });
    expect(steps(later, 3)).toHaveLength(0);
  });

  it("nests steps under their parent, keeps a failed one in view, and offers Retry only when it can be retried", () => {
    const onControl = vi.fn();
    const thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.DONE }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status: StepStatus.FAILED, retryable: true, detail: "Timed out." }),
        agentEvent.step({ id: "t.b", parentId: "t", title: "Basket size", kind: StepKind.CHECK, status: StepStatus.FAILED, detail: "No table." }),
        agentEvent.done("s", "test script"),
      ]),
    );
    render(<ToolSteps steps={steps(thread, 1)} onControl={onControl} />);
    const work = document.querySelector("details.sf-chat-work") as HTMLDetailsElement;
    expect(work.open).toBe(true);
    expect(work.querySelector("summary")?.textContent).toBe("3 steps · 2 failed");
    const task = screen.getByText("Test causes").closest("li")!;
    expect(within(task).getByText("Price changes")).toBeTruthy();
    const retries = screen.getAllByRole("button", { name: "Retry" });
    expect(retries).toHaveLength(1);
    fireEvent.click(retries[0]!);
    expect(onControl).toHaveBeenCalledWith("t.a", "retry", "Price changes, failed: Timed out.");
  });

  it("folds a parent's steps under a summary until the person opens them", () => {
    const thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.DONE }),
        agentEvent.step({ id: "t.b", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status: StepStatus.RUNNING }),
      ]),
    );
    render(<ToolSteps steps={steps(thread, 1)} />);
    const toggle = screen.getByRole("button", { name: "Test causes" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: "Test causes: steps" })).toBeNull();
    expect(screen.getByText("1 of 2 checks done · Price changes: running")).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(screen.getByRole("list", { name: "Test causes: steps" })).getByText("Fewer orders")).toBeTruthy();
  });

  it("opens a parent on its own when a step under it needs the person, and keeps the person's choice after", () => {
    const before = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status: StepStatus.RUNNING }),
      ]),
    );
    const { rerender } = render(<ToolSteps steps={steps(before, 1)} />);
    expect(screen.getByRole("button", { name: "Test causes" }).getAttribute("aria-expanded")).toBe("false");
    const failed = play([{ type: "event", event: agentEvent.step({ id: "t.a", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status: StepStatus.FAILED, retryable: true }) }], before);
    rerender(<ToolSteps steps={steps(failed, 1)} onControl={() => {}} />);
    const toggle = screen.getByRole("button", { name: "Test causes" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    // Retried: nothing needs the person now, but the parent stays open under them.
    const retrying = play([{ type: "event", event: agentEvent.step({ id: "t.a", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status: StepStatus.RUNNING }) }], failed);
    rerender(<ToolSteps steps={steps(retrying, 1)} onControl={() => {}} />);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    // The person's own choice holds, even when a step fails again.
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    rerender(<ToolSteps steps={steps(failed, 1)} onControl={() => {}} />);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("follows the latest change under a parent in its summary while they run, and counts them after", () => {
    let thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.b", parentId: "t", title: "Smaller baskets", kind: StepKind.CHECK, status: StepStatus.RUNNING, progress: { fraction: 0.5, note: "6 of 12 weeks" } }),
      ]),
    );
    const { rerender } = render(<ToolSteps steps={steps(thread, 1)} />);
    expect(screen.getByText("0 of 2 checks done · Smaller baskets: 6 of 12 weeks")).toBeTruthy();
    const step = (value: Parameters<typeof agentEvent.step>[0]) => {
      thread = play([{ type: "event", event: agentEvent.step(value) }], thread);
      // Each update is heard after the last.
      const s = steps(thread, 1).find((x) => x.id === value.id)!;
      s.updatedAt = Math.max(...steps(thread, 1).map((x) => x.updatedAt ?? 0)) + 1;
      rerender(<ToolSteps steps={[...steps(thread, 1)]} />);
    };
    step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.DONE, verdict: { outcome: "partial", reason: "" } });
    expect(screen.getByText("1 of 2 checks done · Fewer orders: Partial")).toBeTruthy();
    step({ id: "t.b", parentId: "t", title: "Smaller baskets", kind: StepKind.CHECK, status: StepStatus.DONE, result: { summary: "Down 4%" } });
    // The parent still runs: not finished yet, though nothing under it runs.
    expect(screen.getByText("2 of 2 checks done · Smaller baskets: Down 4%")).toBeTruthy();
    thread = play([{ type: "event", event: agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.DONE }) }], thread);
    rerender(<ToolSteps steps={[...steps(thread, 1)]} />);
    expect(screen.getByText("2 checks")).toBeTruthy();
  });

  it("writes a parent's line as sentences when asked for prose", () => {
    let thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.b", parentId: "t", title: "Smaller baskets", kind: StepKind.CHECK, status: StepStatus.RUNNING }),
      ]),
    );
    const { rerender, container } = render(<ToolSteps steps={steps(thread, 1)} lines="prose" />);
    const line = () => container.querySelector(".sf-chat-step-count")!.textContent;
    const step = (value: Parameters<typeof agentEvent.step>[0]) => {
      thread = play([{ type: "event", event: agentEvent.step(value) }], thread);
      const s = steps(thread, 1).find((x) => x.id === value.id)!;
      s.updatedAt = Math.max(...steps(thread, 1).map((x) => x.updatedAt ?? 0)) + 1;
      rerender(<ToolSteps steps={[...steps(thread, 1)]} lines="prose" />);
    };
    step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.DONE, verdict: { outcome: "confirmed", reason: "Order count fell in the same weeks" } });
    expect(line()).toBe("Fewer orders is confirmed. Order count fell in the same weeks. One more check is running.");
    step({ id: "t.b", parentId: "t", title: "Smaller baskets", kind: StepKind.CHECK, status: StepStatus.FAILED, retryable: true, detail: "The query timed out" });
    step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.DONE });
    expect(line()).toBe("Both checks are done: one confirmed and one failed.");
  });

  it("folds the whole work while it runs, opens it for a step the person can retry, and keeps the person's choice", () => {
    const at = (status: StepStatus) =>
      steps(
        play(
          turn("Why?", [
            agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
            agentEvent.step({ id: "t.a", parentId: "t", title: "Price changes", kind: StepKind.CHECK, status, retryable: true }),
          ]),
        ),
        1,
      );
    const { container, rerender } = render(<ToolSteps steps={at(StepStatus.RUNNING)} />);
    const work = () => container.querySelector<HTMLDetailsElement>(".sf-chat-work")!;
    expect(work().open).toBe(false);
    expect(work().querySelector("summary")!.textContent).toMatch(/^Working · .* · Price changes$/);
    fireEvent.click(work().querySelector("summary")!);
    expect(work().open).toBe(true);
    fireEvent.click(work().querySelector("summary")!);
    expect(work().open).toBe(false);
    // The person closed it, so a failure does not open it under them.
    rerender(<ToolSteps steps={at(StepStatus.FAILED)} />);
    expect(work().open).toBe(false);
    cleanup();
    const fresh = render(<ToolSteps steps={at(StepStatus.FAILED)} />);
    expect(fresh.container.querySelector<HTMLDetailsElement>(".sf-chat-work")!.open).toBe(true);
  });

  it("draws what any harness sends the same way, one call or several: one head, calls told apart, a failure's reason", () => {
    const call = (id: string, status: StepStatus, detail: string, ms = 0) => agentEvent.step({ id, title: "run_query", tool: "run_query", status, detail, durationMs: BigInt(ms) });
    const thread = play(
      turn("Why?", [
        agentEvent.text("First the totals."),
        call("c1", StepStatus.RUNNING, "SELECT region, SUM(amount)\nFROM sales"),
        call("c1", StepStatus.DONE, "", 900),
        agentEvent.text("Now two checks."),
        call("c2", StepStatus.RUNNING, "-- fewer orders?\nSELECT 1"),
        call("c2", StepStatus.DONE, "", 1100),
        call("c3", StepStatus.RUNNING, "-- prices?\nSELECT 2"),
        call("c3", StepStatus.FAILED, "The query timed out after 30 seconds.", 1500),
      ]),
    );
    const { container } = render(<MessageList thread={thread} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} />);
    const works = [...container.querySelectorAll<HTMLDetailsElement>(".sf-chat-work:not(.sf-chat-worked)")];
    // Each group of calls between words has a head, folded: the tool's name for one call, a count for several.
    expect(works.map((w) => w.querySelector("summary")!.textContent)).toEqual(["run_query", "2 tool calls · 1 failed"]);
    expect(works.map((w) => w.open)).toEqual([false, false]);
    // Calls of one tool are told apart by what they were given; the SQL survives the update that left it out.
    expect([...container.querySelectorAll(".sf-chat-step-peek")].map((p) => p.textContent)).toEqual(["SELECT region, SUM(amount)", "-- fewer orders?"]);
    // A peek is code, so it is highlighted as code is everywhere else.
    const peeks = [...container.querySelectorAll(".sf-chat-step-peek code")];
    expect(peeks.map((c) => c.getAttribute("data-language"))).toEqual(["sql", "sql"]);
    expect(peeks[0]!.querySelector(".sf-tok-keyword")!.textContent).toBe("SELECT");
    expect(peeks[1]!.querySelector(".sf-tok-comment")!.textContent).toBe("-- fewer orders?");
    expect(container.querySelector(".sf-chat-step-failure")!.textContent).toBe("The query timed out after 30 seconds.");
  });

  it("folds a finished reply's work under one line, and pulls its answer, components and conclusion out", () => {
    const call = (id: string, status: StepStatus, detail = "") => agentEvent.step({ id, title: "run_query", tool: "run_query", status, detail });
    const events = [
      agentEvent.text("Let me look."),
      call("c1", StepStatus.RUNNING, "SELECT 1"),
      call("c1", StepStatus.DONE),
      agentEvent.text("Now the drop."),
      call("c2", StepStatus.RUNNING, "SELECT 2"),
      call("c2", StepStatus.FAILED, "Timed out."),
      agentEvent.text("Most of it is fewer orders."),
    ];
    const thread = play(turn("Why?", events));
    // Words, steps, words, steps, words: the last words are the answer; the rest is the work.
    expect([...replyWork(parts(thread, 1))!]).toEqual([0, 1, 2, 3]);
    const { container } = render(<MessageList thread={thread} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} />);
    const reply = container.querySelector('[data-role="assistant"]')!;
    const fold = reply.querySelector<HTMLDetailsElement>(".sf-chat-worked")!;
    expect(fold.querySelector("summary")!.textContent).toMatch(/^Worked.* · 2 tool calls · 1 failed$/);
    // A failure the person cannot retry does not open it; the narration and the calls are inside, the answer is not.
    expect(fold.open).toBe(false);
    expect(fold.textContent).toContain("Now the drop.");
    expect(fold.textContent).not.toContain("Most of it");
    expect(reply.textContent).toContain("Most of it is fewer orders.");
    fireEvent.click(fold.querySelector("summary")!);
    expect(fold.open).toBe(true);

    // Words and one group of steps leave nothing to fold: the words are the answer.
    const streaming = play([{ type: "user", text: "Why?" }, { type: "begin" }, ...events.slice(0, 3).map((event) => ({ type: "event" as const, event }))]);
    expect(replyWork(parts(streaming, 1))).toBeUndefined();
    // With no words after the last call, the last words before it are the answer.
    const ended = play(turn("Why?", events.slice(0, 6)));
    expect([...replyWork(parts(ended, 1))!]).toEqual([0, 1, 3]);
    // One group of steps alone is not folded twice.
    expect(replyWork(parts(play(turn("Why?", [call("c9", StepStatus.DONE)])), 1))).toBeUndefined();
  });

  it("keeps a finished reply's work folded and shows a step the person can retry under it, with Retry", () => {
    const thread = play(
      turn("Why?", [
        agentEvent.text("Checking."),
        agentEvent.step({ id: "a", title: "Fewer orders", tool: "run_query", status: StepStatus.DONE }),
        agentEvent.step({ id: "b", title: "Price changes", tool: "run_query", status: StepStatus.FAILED, retryable: true, detail: "Timed out." }),
        agentEvent.text("Mostly fewer orders."),
      ]),
    );
    const onControl = vi.fn();
    const { container } = render(<MessageList thread={thread} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} onControl={onControl} />);
    const fold = container.querySelector<HTMLDetailsElement>(".sf-chat-worked")!;
    expect(fold.open).toBe(false);
    const asks = container.querySelector(".sf-chat-worked-asks")!;
    expect(asks.textContent).toContain("Price changes");
    expect(asks.textContent).not.toContain("Fewer orders");
    fireEvent.click(within(asks as HTMLElement).getByRole("button", { name: "Retry" }));
    expect(onControl).toHaveBeenCalledWith("b", "retry", "Price changes (run_query), failed: Timed out.");
    // Opened, the step is in its place in the work and not drawn twice.
    fireEvent.click(fold.querySelector("summary")!);
    expect(container.querySelector(".sf-chat-worked-asks")).toBeNull();
  });

  it("runs a retried step again in its own row, as its next attempt, with the failed run kept under Detail", () => {
    const thread = play(
      turn("Why?", [
        agentEvent.text("Checking."),
        agentEvent.step({ id: "a", title: "Fewer orders", tool: "run_query", status: StepStatus.DONE }),
        agentEvent.step({ id: "b", title: "Price changes", tool: "run_query", status: StepStatus.FAILED, retryable: true, durationMs: 30000n, detail: "Timed out." }),
        agentEvent.text("Mostly fewer orders."),
      ]),
    );
    // The retry goes on in the same reply, which stays folded; the step starts again.
    const retrying = play([{ type: "begin", resume: true }, { type: "event", event: agentEvent.step({ id: "b", status: StepStatus.RUNNING }) }], thread);
    const step = steps(retrying, 1).find((s) => s.id === "b")!;
    expect(step).toMatchObject({ title: "Price changes", status: "running", attempt: 2, detail: "", durationMs: 0 });
    expect(step.retryable).toBeUndefined();
    expect(step.earlier).toEqual([{ attempt: 1, status: "failed", detail: "Timed out.", durationMs: 30000 }]);
    expect(steps(retrying, 1)).toHaveLength(2);

    const { container, rerender } = render(<MessageList thread={retrying} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} onControl={() => {}} />);
    expect(container.querySelector<HTMLDetailsElement>(".sf-chat-worked")!.open).toBe(false);
    // Under the folded line the failed row is replaced by the new attempt: no failure, no Retry, one row.
    const asks = container.querySelector(".sf-chat-worked-asks")!;
    expect(asks.querySelectorAll("li")).toHaveLength(1);
    expect(asks.textContent).toContain("Attempt 2");
    expect(asks.querySelector(".sf-chat-step-failure")).toBeNull();
    expect(within(asks as HTMLElement).queryByRole("button", { name: "Retry" })).toBeNull();
    expect(asks.querySelector(".sf-chat-step-earlier")!.textContent).toBe("Attempt 1 failed after 30.0 s: Timed out.");

    // Done, it stays there with how it came out.
    const done = play([{ type: "event", event: agentEvent.step({ id: "b", status: StepStatus.DONE, durationMs: 1200n }) }, { type: "end" }], retrying);
    rerender(<MessageList thread={done} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} onControl={() => {}} />);
    const after = container.querySelector(".sf-chat-worked-asks")!;
    expect(after.querySelector("li")!.getAttribute("data-status")).toBe("done");
    expect(after.textContent).toContain("Attempt 2");
    expect(container.querySelector(".sf-chat-worked summary")!.textContent).not.toContain("failed");
  });

  it("rewrites the reply's words in place when the agent edits them, and keeps what they said before", () => {
    const answered = play(turn("Why?", [agentEvent.text("Mostly fewer orders. The price check timed out; retry it.")]));
    const edited = play(
      [{ type: "begin", resume: true }, { type: "event", event: agentEvent.textEdit("The price check timed out; retry it.", "Prices held steady, so **prices are ruled out**.", "The price check was run again") }, { type: "end" }],
      answered,
    );
    expect(parts(edited, 1)).toEqual([{ kind: "text", text: "Mostly fewer orders. Prices held steady, so **prices are ruled out**." }]);
    expect(edited.messages[1]!.revisions).toEqual([{ before: "The price check timed out; retry it.", after: "Prices held steady, so **prices are ruled out**.", reason: "The price check was run again" }]);
    // Words that are not there are added, so nothing is lost; nothing is recorded as changed.
    const missing = play([{ type: "event", event: agentEvent.textEdit("Never said.", "Also this.") }], edited);
    expect((parts(missing, 1)[0] as { text: string }).text).toBe("Mostly fewer orders. Prices held steady, so **prices are ruled out**.\n\nAlso this.");
    expect(missing.messages[1]!.revisions).toHaveLength(1);

    const { container } = render(<MessageList thread={edited} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} />);
    const revised = container.querySelector<HTMLDetailsElement>(".sf-chat-revised")!;
    expect(revised.open).toBe(false);
    expect(revised.querySelector("summary")!.textContent).toBe("Updated · The price check was run again");
    expect(revised.querySelector("del")!.textContent).toBe("The price check timed out; retry it.");
    expect(revised.querySelector("ins strong")!.textContent).toBe("prices are ruled out");
  });

  it("draws a call run again under a new id in the failed one's row: the same tool and input, or one that names it", () => {
    const call = (id: string, status: StepStatus, sql: string, extra = {}) => agentEvent.step({ id, title: "run_query", tool: "run_query", status, input: { sql }, ...extra });
    const thread = play(
      turn("Why?", [
        call("c1", StepStatus.RUNNING, "SELECT 1 FROM prices"),
        call("c1", StepStatus.FAILED, "SELECT 1 FROM prices", { detail: "The query timed out." }),
        agentEvent.text("Trying again."),
        // A model calls the tool again: a new id, the same input. Its row is the failed one, on attempt 2.
        call("c2", StepStatus.RUNNING, "SELECT 1 FROM prices"),
        call("c2", StepStatus.DONE, "SELECT 1 FROM prices"),
        // A different query is its own call.
        call("c3", StepStatus.RUNNING, "SELECT 2 FROM orders"),
        call("c3", StepStatus.FAILED, "SELECT 2 FROM orders", { detail: "No such table." }),
        // A harness that knows names the step it retries, whatever its input.
        agentEvent.step({ id: "c4", title: "run_query", tool: "run_query", status: StepStatus.RUNNING, input: { sql: "SELECT 2 FROM order_items" }, retryOf: "c3" }),
      ]),
    );
    const all = steps(thread, 1);
    expect(all.map((s) => [s.id, s.status, s.attempt])).toEqual([
      ["c2", "done", 2],
      ["c4", "running", 2],
    ]);
    expect(all[0]!.earlier).toEqual([{ attempt: 1, status: "failed", detail: "The query timed out.", durationMs: 0 }]);
    // The rerun of c1 stays in the first group, before the words, not in a new group after them; c3 started the second.
    expect(parts(thread, 1).map((p) => p.kind)).toEqual(["steps", "text", "steps"]);
  });

  it("finds the words to rewrite even when the agent quotes them loosely, and keeps their marks", () => {
    const answered = play(turn("Why?", [agentEvent.text("Mostly **fewer orders**.\n\nThe price check  timed out, so prices are not ruled out yet.")]));
    const edited = play([{ type: "event", event: agentEvent.textEdit("The price check timed out, so prices are not ruled out yet.", "Prices are ruled out.", "Retried") }], answered);
    expect((parts(edited, 1)[0] as { text: string }).text).toBe("Mostly **fewer orders**.\n\nPrices are ruled out.");
    // What it said before is kept as the reply had it.
    expect(edited.messages[1]!.revisions![0]!.before).toBe("The price check  timed out, so prices are not ruled out yet.");
    // Words found exactly inside bold keep the bold around them.
    const bold = play([{ type: "event", event: agentEvent.textEdit("fewer orders", "smaller baskets") }], edited);
    expect((parts(bold, 1)[0] as { text: string }).text).toBe("Mostly **smaller baskets**.\n\nPrices are ruled out.");
    // Quoted without the marks around a part of them, they are still found, and replaced as the agent wrote them now.
    const plain = play([{ type: "event", event: agentEvent.textEdit("Mostly smaller baskets.", "Mostly **fewer orders**.") }], bold);
    expect((parts(plain, 1)[0] as { text: string }).text).toBe("Mostly **fewer orders**.\n\nPrices are ruled out.");
  });

  it("runs only the latest reply's result as it is drawn; an earlier reply's is folded until opened", () => {
    const query = (id: string) => [agentEvent.step({ id, title: "run_query", tool: "run_query", status: StepStatus.RUNNING, input: { sql: "SELECT 1 FROM orders" } }), agentEvent.step({ id, title: "run_query", tool: "run_query", status: StepStatus.DONE }), agentEvent.text("It is one.")];
    const thread = play([...turn("One?", query("a")), ...turn("Again?", query("b"))]);
    const { container } = render(
      <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
        <MessageList thread={thread} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} resultSource="mem" />
      </DataSourceProvider>,
    );
    const [first, last] = [...container.querySelectorAll('[data-role="assistant"]')];
    const folded = first!.querySelector<HTMLDetailsElement>("details.sf-chat-answer-result")!;
    expect(folded.open).toBe(false);
    expect(folded.querySelector(".sf-query-result, [role=tablist]")).toBeNull();
    expect(last!.querySelector("div.sf-chat-answer-result")).not.toBeNull();
    expect(last!.querySelector("details.sf-chat-answer-result")).toBeNull();
  });

  it("knows the query a step ran, after any comments, and only once it is done", () => {
    const step = (detail: string, status: "done" | "running" = "done", input?: Record<string, unknown>) => ({ id: "s", title: "run_query", tool: "run_query", status, detail, durationMs: 0, ...(input ? { input } : {}) }) as never;
    expect(stepQuery(step("-- by region\nSELECT 1"))).toBe("-- by region\nSELECT 1");
    expect(stepQuery(step("", "done", { sql: "with t as (select 1) select * from t" }))).toBe("with t as (select 1) select * from t");
    expect(stepQuery(step("SELECT 1", "running"))).toBeUndefined();
    expect(stepQuery(step("Timed out."))).toBeUndefined();
    expect(stepQuery(step("DELETE FROM t"))).toBeUndefined();
  });

  it("opens the steps above one the agent asks to show", () => {
    const thread = play(
      turn("Why?", [
        agentEvent.step({ id: "t", title: "Test causes", kind: StepKind.TASK, status: StepStatus.RUNNING }),
        agentEvent.step({ id: "t.a", parentId: "t", title: "Fewer orders", kind: StepKind.CHECK, status: StepStatus.DONE, reveal: true }),
        agentEvent.step({ id: "u", title: "Look", kind: StepKind.TASK, status: StepStatus.DONE }),
        agentEvent.step({ id: "u.a", parentId: "u", title: "List tables", kind: StepKind.TOOL, status: StepStatus.DONE }),
      ]),
    );
    expect(steps(thread, 1).find((s) => s.id === "t.a")?.reveal).toBe(true);
    render(<ToolSteps steps={steps(thread, 1)} />);
    expect(screen.getByRole("button", { name: "Test causes" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Look" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("shows a verdict as words and progress as a progress bar", () => {
    render(
      <ToolSteps
        steps={[
          { id: "a", title: "Fewer orders", tool: "", detail: "", durationMs: 0, status: "done", kind: "check", verdict: { outcome: "ruled_out", reason: "Held steady" } },
          { id: "b", title: "Refresh", tool: "", detail: "", durationMs: 0, status: "running", background: true, progress: { fraction: 0.5, note: "5 of 10" }, startedAt: Date.now() },
        ]}
      />,
    );
    expect(screen.getByText("Ruled out")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Refresh: progress" });
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.getAttribute("aria-valuetext")).toBe("5 of 10");
    expect(screen.getByText("in the background")).toBeTruthy();
  });

  it("draws the plan with the steps' flow, in a reply", () => {
    const thread = play(turn("Why?", [agentEvent.plan({ id: "p", title: "Find out why", items: [{ id: "1", title: "Look", status: PlanItemStatus.DONE }, { id: "2", title: "Test", status: PlanItemStatus.IN_PROGRESS }] }), agentEvent.done("s", "test script")]));
    render(<MessageList thread={thread} catalog={analyticsCatalog} renderers={{}} onAction={() => {}} onAnswer={() => {}} />);
    expect(screen.getByText("Find out why")).toBeTruthy();
    expect(document.querySelector(".sf-chat-plan")).toBeTruthy();
    cleanup();
    render(<PlanCard plan={{ id: "p", title: "Plan", items: [{ id: "1", title: "Look", status: "blocked", note: "" }] }} />);
    expect(screen.getByText("Look")).toBeTruthy();
  });
});
