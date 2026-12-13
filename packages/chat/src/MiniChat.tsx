import { placePanel } from "@surfaces-ui/components";
import type { Catalog } from "@surfaces-ui/spec";
import type { ComponentRenderer } from "@surfaces-ui/spec/react";
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { MessageList, Suggestions } from "./Chat.js";
import { Composer, type ComposerHandle } from "./ChatComposer.js";
import { ChatIcon } from "./icons.js";
import { type ReplyActions, type ReplyContext, type ReplyHandoff, type ReplyHelp, type ReplyRef, aboutReply } from "./reply.js";
import type { ChatThread } from "./thread.js";
import { useChat } from "./useChat.js";

export interface MiniChatProps {
  /** The help agent and what it offers. */
  help: ReplyHelp;
  /** The reply it is about, as the agent is told of it (`replyContext`). Left out: help about nothing in particular. */
  about?: ReplyContext;
  /** That reply, for callbacks. */
  reply?: ReplyRef;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** The help chat as it was left, to go on from. Read once. */
  initialThread?: ChatThread;
  /** Told the thread whenever a turn ends, and as it stands when the chat closes, so it can be kept. */
  onThreadChange?(thread: ChatThread): void;
  /** "Continue in chat" was pressed. Without it the button is not drawn. The chat closes after. */
  onContinue?(handoff: ReplyHandoff): void;
  /** Close was pressed, or Escape. The host puts focus back where it came from. */
  onClose(): void;
  /** What a person can do about the help agent's own answers: `onRate` and `copy` are used, the rest ignored. */
  replyActions?: ReplyActions;
  /** The button it was opened from: it is placed by it. */
  anchor?: HTMLElement | null;
  /** The conversation it sits beside: narrower than 30rem, the chat docks along its bottom edge instead. */
  within?: HTMLElement | null;
}

type TopLayer = HTMLElement & { showPopover?(): void; hidePopover?(): void };
const DOCK_BELOW_REM = 30;

/** A thread as it is kept: nothing in it still streaming. */
const settled = (thread: ChatThread): ChatThread => ({ ...thread, status: thread.status === "streaming" ? "idle" : thread.status, messages: thread.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m)) });

/**
 * A small help chat beside a conversation: one thread, about one reply, answered by a separate agent that only
 * explains. It is the conversation's own parts in a smaller frame (`MessageList`, `Suggestions`, `Composer`, `useChat`)
 * with nothing of a full chat's setup: no files, models, sessions or approvals. A non-modal dialog: the conversation
 * behind it stays usable and is never changed by it. Escape or Close ends it; "Continue in chat" hands one message
 * to the main conversation for the person to send.
 */
export function MiniChat(props: MiniChatProps) {
  const { help, about, reply, catalog, renderers, anchor, within, onClose } = props;
  const agent = useMemo(() => aboutReply(help.agent, about), [help.agent, about]);
  const chat = useChat(agent, { catalog, agentId: help.agentId, initial: props.initialThread });
  const { thread } = chat;
  const panel = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);

  // Kept when a turn ends and when the chat closes; a reply on its way is not written into the conversation piece by piece.
  const latest = useRef(thread);
  latest.current = thread;
  const kept = useRef<ChatThread | undefined>(props.initialThread);
  const keep = useRef(props.onThreadChange);
  keep.current = props.onThreadChange;
  const sync = useCallback(() => {
    if (kept.current === latest.current || latest.current.messages.length === 0) return;
    kept.current = latest.current;
    keep.current?.(settled(latest.current));
  }, []);
  useEffect(() => {
    if (thread.status !== "streaming") sync();
  }, [thread, sync]);
  useEffect(() => sync, [sync]);

  const place = useCallback(() => {
    const element = panel.current;
    if (!element) return;
    const view = { width: document.documentElement.clientWidth || window.innerWidth, height: document.documentElement.clientHeight || window.innerHeight };
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const frame = within?.getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(element).marginTop) || 0;
    if (frame && frame.width > 0 && frame.width < DOCK_BELOW_REM * rem) {
      // Docked: the width of the conversation, along its bottom edge.
      element.dataset.docked = "true";
      element.style.width = `${frame.width}px`;
      // No taller than the conversation it covers, so it never lies over a control beside it; a very short conversation still gets a usable chat.
      element.style.maxHeight = `${Math.max(frame.height, 16 * rem)}px`;
      element.style.left = `${frame.left - gap}px`;
      element.style.top = `${Math.max(0, Math.min(frame.bottom, view.height) - element.offsetHeight) - gap}px`;
      return;
    }
    delete element.dataset.docked;
    element.style.width = "";
    const trigger = anchor?.isConnected ? anchor.getBoundingClientRect() : (frame ?? { left: 0, top: 0, right: 0, bottom: 0 });
    const at = placePanel({ trigger, panel: { width: element.offsetWidth, height: element.scrollHeight + element.offsetHeight - element.clientHeight }, viewport: view, gap, align: "start", rtl: getComputedStyle(element).direction === "rtl" });
    element.style.left = `${at.left - gap}px`;
    element.style.top = `${at.top - gap}px`;
    element.style.maxHeight = `${at.maxHeight}px`;
  }, [anchor, within]);

  // In the top layer where the browser has one, so nothing around the conversation can clip it.
  useLayoutEffect(() => {
    const element = panel.current as TopLayer | null;
    if (!element) return;
    try {
      if (typeof element.showPopover === "function" && !element.matches(":popover-open")) {
        element.setAttribute("popover", "manual");
        element.showPopover();
      }
    } catch {
      // No top layer here: it is drawn in place, above the page.
    }
    place();
    composer.current?.focus();
  }, [place]);
  useLayoutEffect(() => {
    place();
  }, [thread, place]);
  useEffect(() => {
    const moved = (event: Event) => {
      if (!(event.target instanceof Node && panel.current?.contains(event.target))) place();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", moved, true);
    const watch = typeof ResizeObserver !== "undefined" && within ? new ResizeObserver(place) : undefined;
    if (within) watch?.observe(within);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", moved, true);
      watch?.disconnect();
    };
  }, [place, within]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  const hand = (handoff: Omit<ReplyHandoff, "reply">) => {
    props.onContinue?.({ ...handoff, ...(reply ? { reply } : {}) });
    onClose();
  };
  const asked = thread.messages.findLast((m) => m.role === "user");
  const lastAsked = (asked?.parts ?? []).flatMap((p) => (p.kind === "text" ? [p.text] : [])).join("");
  // One way to continue at a time: where the agent's latest reply suggests a message, its button is the one.
  const suggested = thread.messages.at(-1)?.parts.some((p) => p.kind === "handoff") ?? false;
  const suggestions = thread.messages.length === 0 ? (help.starters ?? []) : thread.status === "idle" ? thread.suggestions : [];
  const guide = props.replyActions;
  const actions: ReplyActions | undefined = guide && (guide.onRate || guide.copy) ? { ...(guide.onRate ? { onRate: guide.onRate } : {}), ...(guide.copy ? { copy: guide.copy } : {}) } : undefined;
  const title = about ? "Help with this reply" : "Help";

  return (
    <div ref={panel} className="sf-chat-mini" role="dialog" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
      <header className="sf-chat-mini-head">
        <div className="sf-chat-mini-title">
          <strong>{title}</strong>
          <span>Explains only. It changes nothing.</span>
        </div>
        {props.onContinue && lastAsked && !suggested && (
          <button type="button" className="sf-button sf-chat-mini-continue" title="Put your last question in the main chat, for you to send" onClick={() => hand({ text: lastAsked, reason: "", from: "person" })}>
            Continue in chat
          </button>
        )}
        <button type="button" className="sf-chat-reply-tool" aria-label="Close help" title="Close (Escape)" onClick={onClose}>
          <ChatIcon name="close" />
        </button>
      </header>
      <MessageList
        thread={thread}
        catalog={catalog}
        renderers={renderers}
        onAction={chat.act}
        onAnswer={chat.answer}
        onRate={chat.rate}
        replyActions={actions}
        aboutMessageId={about?.messageId ?? 0}
        onHandoff={props.onContinue ? (text, reason) => hand({ text, reason, from: "agent" }) : undefined}
        label={title}
        empty={help.empty ?? (about ? "Ask about this reply. This chat explains; it does not change anything." : "Ask how something works. This chat explains; it does not change anything.")}
      />
      <Suggestions items={suggestions} onPick={(text) => chat.send(text)} />
      <Composer handleRef={composer} onSend={(text) => chat.send(text)} onStop={chat.stop} streaming={thread.status === "streaming"} label={about ? "Question about this reply" : "Question"} placeholder={about ? "Ask about this reply" : "Ask a question"} />
    </div>
  );
}
