import { Composer, MessageList, Suggestions, useChat } from "@surfaces-ui/chat";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import type { AgentBackend } from "@surfaces-ui/agent";
import { forwardRef, useImperativeHandle } from "react";

const STARTERS = [
  "A lonely ghost wants a friend in a haunted town, paper cut-out",
  "A fox and a bear race through the forest, low poly",
  "Two penguins try to stay warm in the snow, toon",
  "A wizard cat loses her hat in a tiny city, voxel",
];

export interface ChatHandle {
  send(text: string): void;
}

/** The conversation with the director, built from the chat's parts so other panels can hand it a request. */
export const DirectorChat = forwardRef<ChatHandle, { agent: AgentBackend; generatedNote: string }>(function DirectorChat({ agent, generatedNote }, ref) {
  const chat = useChat(agent, { catalog: analyticsCatalog });
  useImperativeHandle(ref, () => ({ send: (text) => chat.send(text) }), [chat]);
  const { thread } = chat;
  const suggestions = thread.messages.length === 0 ? STARTERS : thread.status === "idle" ? thread.suggestions : [];
  return (
    <section className="sf-chat dio-chat" aria-label="Director">
      <MessageList thread={thread} catalog={analyticsCatalog} renderers={lazyAnalyticsRenderers} onAction={chat.act} onAnswer={chat.answer} onReport={chat.report} onProblem={chat.problem} empty={`Describe a short story: who, where, what they want, and a look. ${generatedNote}`} />
      <Suggestions items={suggestions} onPick={(text) => chat.send(`New story: ${text}`)} />
      <Composer onSend={chat.send} onStop={chat.stop} streaming={thread.status === "streaming"} placeholder="A story idea, or a change: “make Pip taller”" />
    </section>
  );
});
