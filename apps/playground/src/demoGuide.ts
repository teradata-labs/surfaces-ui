import { type AgentBackend, agentEvent, scriptedAgent } from "@surfaces-ui/agent";

/** Offered before the first question in a help chat. */
export const guideStarters = ["Explain this answer", "Where did this come from?", "Check this answer", "Explain the SQL", "Say it shorter"];

const WORK = /\b(break|drill|split|add|change|remove|filter|sort|chart|plot|show me|build|make|run|compare|export)\b/i;
const pick = (text: string, label: string) => text.match(new RegExp(`^${label}:\\s*(.*)$`, "m"))?.[1]?.trim() ?? "";

/**
 * The help agent of the playground's chat: a script, not a model. It answers about the reply it is told of (the
 * `<reply>` block a help chat puts before the first question), only explains, and words a message for the main chat
 * when asked for work. It keeps what it was told for each session, since the block comes once.
 */
export function demoGuide(): AgentBackend {
  const told = new Map<string, string>();
  let sessions = 0;
  return scriptedAgent((request) => {
    const said = request.input?.case === "text" ? request.input.value : "";
    const block = said.match(/<reply>[\s\S]*<\/reply>/)?.[0];
    const sessionId = request.sessionId || `guide-${++sessions}`;
    if (block) told.set(sessionId, block);
    const reply = told.get(sessionId) ?? "";
    const asked = said.replace(/<reply>[\s\S]*<\/reply>\s*/, "").trim();
    const question = pick(reply, "Asked");
    const by = pick(reply, "Answered by");
    const answer = reply.match(/^Answer:\n([\s\S]*?)(?=\n(?:Steps taken:|Components drawn|<\/reply>))/m)?.[1]?.trim() ?? "";
    const steps = reply.match(/^Steps taken:\n([\s\S]*?)(?=\n(?:Components drawn|<\/reply>))/m)?.[1]?.trim() ?? "";
    const drawn = [...reply.matchAll(/"component":"([A-Za-z]+)"/g)].map((m) => m[1]);
    const done = agentEvent.done(sessionId, "scripted guide (not a model)");
    const next = agentEvent.suggestions(guideStarters.filter((s) => s.toLowerCase() !== asked.toLowerCase()).slice(0, 3));

    if (/sql|query/i.test(asked)) {
      const text = steps ? `These are the steps the agent took for this reply, with what each ran:\n\n${steps}` : "This reply ran no query that it reported, so there is no SQL to explain.";
      return [agentEvent.text(text), next, done];
    }
    if (/where|source|come from|sure/i.test(asked)) {
      const text = `It was answered by ${by || "an agent that did not say who it is"}.${steps ? ` It took ${steps.split("\n- ").length} step(s) to get there; ask me to explain the SQL to see them.` : " It reported no steps, so I cannot show where the figures came from."}${drawn.length ? ` It drew: ${[...new Set(drawn)].join(", ")}.` : ""} I am a script and cannot judge how sure it is.`;
      return [agentEvent.text(text), next, done];
    }
    if (/check|verify|right|correct/i.test(asked)) {
      const text = `I am a script, so I cannot judge it. A real guide would compare the answer with the steps it reports${steps ? "" : " (this reply reports none)"} and the project's notes, say what holds and what it could not confirm, and run nothing.`;
      return [agentEvent.text(text), next, done];
    }
    if (/short/i.test(asked)) {
      const first = answer.split(/(?<=[.!?])\s/)[0] ?? "";
      return [agentEvent.text(first || "The reply has no text to shorten; it is drawn rather than written."), next, done];
    }
    if (WORK.test(asked) && !/^explain/i.test(asked)) {
      return [agentEvent.handoff(asked.replace(/\s+/g, " "), "That is work for the main chat's agent: I only explain what is already here."), next, done];
    }
    const text = `You asked the main chat: "${question || "(nothing)"}". ${answer ? `It answered in words: ${answer.slice(0, 280)}` : "Its answer is drawn rather than written."}${drawn.length ? ` It drew ${[...new Set(drawn)].join(", ")} to show it.` : ""}`;
    return [agentEvent.text(text), next, done];
  }, 20);
}
