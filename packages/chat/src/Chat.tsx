import type { AgentBackend } from "@surfaces-ui/agent";
import type { AgentInfo } from "@surfaces-ui/proto";
import { type DataRef, type ImageResolver, ImageResolverProvider, Markdown, QueryResult, addDataRefs, dataRefLabel, hasDataRefs, readDataRefs, safeImageAddress, sameDataRef, WorkingLine } from "@surfaces-ui/components";
import { type Catalog, type SurfaceAction, analyticsCatalog } from "@surfaces-ui/spec";
import { type ComponentRenderer, type SurfaceNote, SurfaceView, lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import { type DragEvent, type FormEvent, type KeyboardEvent, type Ref, memo, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { ApprovalCard } from "./Approval.js";
import { ChatIcon } from "./icons.js";
import { type AttachResult, Composer, type ComposerContext, type ComposerHandle, type ComposerProps } from "./ChatComposer.js";
import { MiniChat } from "./MiniChat.js";
import { ReplyToolbar } from "./ReplyToolbar.js";
import { type ReplyActions, type ReplyHandoff, replyContext, replyQuestion, replyRef, replyText } from "./reply.js";
import { speakableText } from "./speech.js";
import { CHAT_RESULT_VIEWS, PlanCard, ReplyWork, StepResult, ToolSteps, type WorkLines, replyWork, stepQuery } from "./Work.js";
import type { ChatActions, ChatActor, ChatAttachment, ChatButton, ChatMessage, ChatThread, ChatUsage } from "./thread.js";
import type { ChatProvider } from "./selectors.js";
import { type ChatSettings, type UseChat, type UseChatOptions, useChat } from "./useChat.js";

export interface ActionsCardProps {
  actions: ChatActions;
  /** A press: the button's id, and the choice it belongs to when it is in one. Never called for a disabled button. */
  onPress(buttonId: string, choiceId?: string): void;
}

function ActionButtons({ buttons, label, onPress }: { buttons: ChatButton[]; label?: string; onPress(id: string): void }) {
  const uid = useId();
  if (buttons.length === 0) return null;
  return (
    <div className="sf-chat-actions-row" role={label ? "group" : undefined} aria-label={label}>
      {buttons.map((button, i) => {
        const why = button.reason ? `${uid}-${i}` : undefined;
        return (
          <span key={button.id} className="sf-chat-actions-button">
            <button
              type="button"
              className="sf-button"
              data-variant={button.variant}
              // Not `disabled`: a disabled button cannot be reached by keyboard, and then neither can its reason.
              aria-disabled={button.disabled || undefined}
              aria-label={button.ariaLabel}
              aria-describedby={why}
              title={button.reason}
              onClick={() => {
                if (!button.disabled) onPress(button.id);
              }}
            >
              {button.label}
            </button>
            {why && (
              <span id={why} className="sf-a2-visually-hidden">
                {button.reason}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/**
 * What a person can do about a reply, under it: a row of buttons, or several
 * alternatives one row each with buttons for the whole set after them. The
 * host decides what a press does and, once it is handled, replaces the
 * buttons with what became of it (`outcome`).
 */
export function ActionsCard({ actions, onPress }: ActionsCardProps) {
  const choices = actions.choices ?? [];
  return (
    <div className="sf-chat-actions" role="group" aria-label={actions.title || "Actions"} data-handled={actions.outcome !== undefined || undefined}>
      {actions.title && <p className="sf-chat-actions-title">{actions.title}</p>}
      {actions.detail && <p className="sf-chat-actions-detail">{actions.detail}</p>}
      {actions.outcome !== undefined ? (
        <p className="sf-chat-actions-outcome" role="status">
          {actions.outcome}
        </p>
      ) : (
        <>
          {choices.length > 0 && (
            <ul className="sf-chat-actions-choices" aria-label="Choices">
              {choices.map((choice) => (
                <li key={choice.id}>
                  <p className="sf-chat-actions-choice">
                    <span className="sf-chat-actions-title">{choice.title}</span>
                    {choice.detail && <span className="sf-chat-actions-detail"> · {choice.detail}</span>}
                  </p>
                  <ActionButtons buttons={choice.buttons} label={choice.title} onPress={(id) => onPress(id, choice.id)} />
                </li>
              ))}
            </ul>
          )}
          <ActionButtons buttons={actions.buttons ?? []} label={choices.length > 0 ? "All choices" : undefined} onPress={(id) => onPress(id)} />
        </>
      )}
    </div>
  );
}

export interface MessageListProps {
  thread: ChatThread;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  onAction(action: SurfaceAction): void;
  onAnswer: UseChat["answer"];
  /**
   * The source a query the agent ran is run on again to show its result: a step that ran one offers it as a table, a
   * chart, a report builder or its SQL, and a reply that drew nothing shows its last query's result under its answer.
   * Without it, a query is shown as its SQL only.
   */
  resultSource?: string;
  /** Retry or cancel a step the agent reported (`useChat`'s `control`). Without it, a failed step offers no Retry. */
  onControl?: UseChat["control"];
  /** How a parent step's line reads: "short" ("1 of 3 checks done · Fewer orders: Confirmed", the default) or "prose" (sentences). */
  workLines?: WorkLines;
  /** Where each drawn surface stands and what went wrong with it, kept for the agent's next turn (`useChat`'s `report` and `problem`). */
  onReport?: UseChat["report"];
  onProblem?: UseChat["problem"];
  /** Told what a person does in a drawn component as they do it, with where. For a host that keeps its own context for an agent. */
  onContext?(note: SurfaceNote & { surfaceId: string; componentId: string }): void;
  /** A press on a button in an actions part (`ChatActions`): the part's id, the button's id, and its choice's id when it is in one. */
  onPartAction?(partId: string, actionId: string, choiceId?: string): void;
  /** Shown when the thread is empty. */
  empty?: string;
  /**
   * How an image an agent named is drawn, in its replies' Markdown and in any `Image` it draws: turns the name or address
   * it wrote into the address to load, or nothing (the description is shown). Without it, or a resolver given above
   * (`ImageResolverProvider`), no image an agent wrote is loaded. Not used for a person's own attachments (`ChatAttachment.preview`).
   */
  resolveImage?: ImageResolver;
  /**
   * What a person can do about a finished reply, as a toolbar under it (`ReplyActions`): rate, read aloud, copy, give
   * feedback, and ask about it in a help chat. A button is drawn only for an entry given; without this there is no toolbar.
   */
  replyActions?: ReplyActions;
  /** Keeps a rating in the thread (`useChat`'s `rate`). Without it the list remembers ratings only while it is on the page. */
  onRate?: UseChat["rate"];
  /** Keeps a help chat with the conversation (`useChat`'s `aside`). Without it the list keeps help chats only while it is on the page. */
  onAside?: UseChat["aside"];
  /** "Continue in chat" on a suggested message (a `handoff` part). Without it the message is shown with no button. */
  onHandoff?(text: string, reason: string): void;
  /** Where "Continue in chat" in a help chat goes when `replyActions.help.onContinue` is not given: `Chat` puts the message in its composer. */
  onContinue?(handoff: ReplyHandoff): void;
  /** Set on a help chat's own list: the reply of the main conversation it is about, named in its callbacks (`ReplyRef.aboutMessageId`). */
  aboutMessageId?: number;
  /** The list's name for assistive technology. Default "Conversation". */
  label?: string;
}

/** What the list holds for one reply's toolbar, beyond the thread. */
interface ReplyTools {
  rating: ChatMessage["rating"];
  speaking: boolean;
  helpOpen: boolean;
  helpKept: boolean;
  rate(rating: ChatMessage["rating"]): void;
  speak(): void;
  stopSpeaking(): void;
  help?(button: HTMLButtonElement): void;
}

/** Pictures and files a person attached to their message, as chips with a thumbnail where there is one. */
function AttachedChips({ attachments }: { attachments: ChatAttachment[] }) {
  return (
    <ul className="sf-chat-references sf-chat-attachments" aria-label="Attached files">
      {attachments.map((one) => {
        // The preview is the host's own (a blob it made from the file), never an address a model wrote.
        const picture = one.mediaType.startsWith("image/") ? safeImageAddress(one.preview) : undefined;
        return (
          <li key={one.id ?? one.name} className="sf-chat-reference" data-kind="attachment" data-thumbnail={picture ? true : undefined}>
            {picture ? <img className="sf-chat-thumbnail" src={picture} alt="" loading="lazy" decoding="async" /> : null}
            <span>{one.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** What an agent is doing while its reply is on its way, in words, from the reply's parts so far. */
export function workingWords(message: ChatMessage): string {
  const last = message.parts.at(-1);
  if (!last) return "Waiting for the agent to start…";
  if (last.kind === "steps") {
    const running = last.steps.findLast((s) => s.status === "running");
    if (running) return running.title ? /[.…]$/.test(running.title) ? running.title : `${running.title}…` : "Running a step…";
    return last.steps.at(-1)?.status === "failed" ? "A step failed. Working out what to do instead…" : "Deciding what to do with what it found…";
  }
  if (last.kind === "text") return "Writing its answer…";
  if (last.kind === "surface") return "Drawing…";
  return "Working…";
}

/** "Updated · The price check was run again", or "Updated 2 times", for the line over an answer's earlier wording. */
function revisedLine(revisions: NonNullable<ChatMessage["revisions"]>): string {
  const reasons = [...new Set(revisions.map((r) => r.reason.trim()).filter(Boolean))];
  if (revisions.length === 1 || reasons.length === 1) return reasons[0] ? `Updated · ${reasons[0]}` : "Updated";
  return `Updated ${revisions.length} times`;
}

type MessageViewProps = MessageListProps & { message: ChatMessage; tools?: ReplyTools; latest?: boolean };

/**
 * A reply is drawn again only when something it shows changed: its own message (the reducer keeps every other
 * message as it was), the surfaces it may draw, or a prop. While a reply streams, a word added to it no longer draws
 * every earlier reply again (their Markdown, work and results), which made each word cost more as a conversation grew.
 * A toolbar's functions close over what is compared here, so only its data is compared.
 */
function sameMessageView(a: MessageViewProps, b: MessageViewProps): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof MessageViewProps)[]);
  for (const key of keys) {
    if (key === "thread") {
      if (a.thread.surfaces !== b.thread.surfaces) return false;
    } else if (key === "tools") {
      const [x, y] = [a.tools, b.tools];
      if (!x || !y ? x !== y : x.rating !== y.rating || x.speaking !== y.speaking || x.helpOpen !== y.helpOpen || x.helpKept !== y.helpKept || !x.help !== !y.help) return false;
    } else if (a[key] !== b[key]) return false;
  }
  return true;
}
const MessageItem = memo(MessageView, sameMessageView);

function MessageView({ message, thread, catalog, renderers, onAction, onAnswer, onControl, workLines, resultSource, onReport, onProblem, onContext, onPartAction, onHandoff, replyActions, aboutMessageId, tools, latest }: MessageViewProps) {
  // A result shown while its reply was the latest stays shown after the next question: it does not fold away under
  // the person. Only a conversation opened later starts with earlier replies' results folded.
  const shownResult = useRef(false);
  if (latest) shownResult.current = true;
  const runsResult = latest || shownResult.current;
  if (message.role === "user") {
    return (
      <article className="sf-chat-message" data-role="user" data-message-id={message.id}>
        <span className="sf-a2-visually-hidden">You said:</span>
        <p>{message.parts.map((p) => (p.kind === "text" ? p.text : "")).join("")}</p>
        {message.parts.map((p, i) =>
          p.kind === "references" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: a message's parts do not move.
            <ul key={i} className="sf-chat-references" aria-label="Attached">
              {p.references.map((ref) => (
                <li key={`${ref.sourceId}/${dataRefLabel(ref)}`} className="sf-chat-reference" data-kind={ref.kind}>
                  {dataRefLabel(ref)}
                </li>
              ))}
            </ul>
          ) : p.kind === "attachments" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: a message's parts do not move.
            <AttachedChips key={i} attachments={p.attachments} />
          ) : null,
        )}
      </article>
    );
  }
  // Nothing is folded while a reply first streams, so its work is seen as it happens; a finished reply that goes on (a
  // retry) keeps its fold, and the step being run again replaces its failed row under the folded line.
  const work = message.streaming && !message.resumed ? undefined : replyWork(message.parts);
  // A reply that drew nothing still has a result: the last query it ran, under its answer, as a table, a chart, a
  // report builder or its SQL.
  const lastQuery = !message.streaming && resultSource && !message.parts.some((p) => p.kind === "surface") ? message.parts.flatMap((p) => (p.kind === "steps" ? p.steps : [])).map(stepQuery).findLast(Boolean) : undefined;
  // One loader at a time: while a step runs, the work's head shows it; the reply's own line is for the time between.
  const stepRunning = message.parts.some((p) => p.kind === "steps" && p.steps.some((s) => (s.status === "running" || s.status === "preparing") && !s.background));
  const first = work ? Math.min(...work) : -1;
  const drawPart = (part: ChatMessage["parts"][number], index: number): React.ReactNode => {
    switch (part.kind) {
      case "text":
        return <Markdown key={index} text={part.text} />;
      case "steps":
        return <ToolSteps key={index} steps={part.steps} {...(onControl ? { onControl } : {})} {...(workLines ? { lines: workLines } : {})} {...(resultSource ? { resultSource } : {})} />;
      case "plan":
        return <PlanCard key={index} plan={part.plan} />;
      case "surface": {
        const surface = thread.surfaces[part.surfaceId];
        // Agent-drawn components are checked against the catalog before they are drawn.
        const key = part.surfaceId;
        return surface ? (
          <SurfaceView
            key={index}
            surface={surface}
            catalog={catalog}
            renderers={renderers}
            onAction={onAction}
            onDataChange={(data) => onReport?.(key, { data })}
            onControlsChange={(componentId, controls) => onReport?.(key, { componentId, controls })}
            onContext={(componentId, note) => {
              onReport?.(key, { componentId, note });
              onContext?.({ ...note, surfaceId: key, componentId });
            }}
            onProblem={(problem) => onProblem?.(key, problem)}
            className="sf-chat-surface"
          />
        ) : null;
      }
      case "approval":
        return <ApprovalCard key={index} approval={part.approval} onAnswer={onAnswer} />;
      case "actions":
        return <ActionsCard key={index} actions={part.actions} onPress={(actionId, choiceId) => onPartAction?.(part.actions.id, actionId, choiceId)} />;
      case "handoff":
        return (
          <div key={index} className="sf-chat-handoff" role="group" aria-label="Suggested for the main chat">
            <p className="sf-chat-actions-detail">{part.reason || "This is work for the main chat. A message you could send there:"}</p>
            <blockquote>{part.text}</blockquote>
            {onHandoff && (
              <div className="sf-chat-actions-row">
                <button type="button" className="sf-button" data-variant="primary" title="Put this message in the main chat, for you to send" onClick={() => onHandoff(part.text, part.reason)}>
                  Continue in chat
                </button>
              </div>
            )}
          </div>
        );
      case "references":
      case "attachments":
        // Attachments belong to what a person sent; a reply has none.
        return null;
      default:
        return (
          <p key={index} className="sf-chat-error" role="alert">
            {part.code === "CANCELLED" ? "Stopped." : part.message}
          </p>
        );
    }
  };
  return (
    <article className="sf-chat-message" data-role="assistant" data-message-id={message.id} tabIndex={-1} aria-busy={message.streaming}>
      <span className="sf-a2-visually-hidden">The agent replied:</span>
      {message.parts.map((part, index) => {
        // Once a reply is done, its work (plan, steps and the words between them) folds under one line where it began,
        // so the answer, the components and the conclusion stand on their own. While it streams, all of it shows.
        if (work?.has(index)) {
          if (index !== first) return null;
          const folded = [...work].map((i) => message.parts[i]!);
          return <ReplyWork key={index} parts={folded} draw={(p, i) => drawPart(p, i)} drawAsks={(steps) => drawPart({ kind: "steps", steps }, -1)} />;
        }
        return drawPart(part, index);
      })}
      {/* Only the latest reply runs its query as it is drawn; an earlier one offers it, folded, and runs it on a press,
          so opening a long conversation does not send every reply's query to the source at once. */}
      {lastQuery && resultSource && runsResult && (
        <div className="sf-chat-answer-result">
          <QueryResult sourceId={resultSource} sql={lastQuery} views={CHAT_RESULT_VIEWS} height={320} />
        </div>
      )}
      {lastQuery && resultSource && !runsResult && <StepResult sql={lastQuery} sourceId={resultSource} title="Result" className="sf-chat-answer-result" />}
      {/* Words the agent rewrote in place are never changed silently: the answer says it was updated, and why, and keeps
          what it said before behind a press. */}
      {message.revisions && message.revisions.length > 0 && (
        <details className="sf-chat-step-open sf-chat-revised">
          <summary>
            {revisedLine(message.revisions)}
            <ChatIcon name="chevron" />
          </summary>
          <ul>
            {message.revisions.map((revision, i) => (
              <li key={i}>
                <p>
                  <span className="sf-chat-revised-label">Before</span> <del><Markdown text={revision.before} inline /></del>
                </p>
                <p>
                  <span className="sf-chat-revised-label">Now</span> {revision.after ? <ins><Markdown text={revision.after} inline /></ins> : <em>removed</em>}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {message.streaming && !stepRunning && <WorkingLine className="sf-chat-thinking" label={message.progress || workingWords(message)} seed={String(message.id)} announce={false} />}
      {!message.streaming && message.generatedBy && <p className="sf-chat-by">Answered by {message.generatedBy}</p>}
      {!message.streaming && replyActions && tools && (
        <ReplyToolbar
          reply={replyRef(thread, message, aboutMessageId)}
          text={replyText(message)}
          question={replyQuestion(thread, message.id)}
          actions={replyActions}
          rating={tools.rating}
          onRate={tools.rate}
          speaking={tools.speaking}
          onSpeak={tools.speak}
          onStopSpeaking={tools.stopSpeaking}
          helpOpen={tools.helpOpen}
          helpKept={tools.helpKept}
          onHelp={tools.help}
        />
      )}
    </article>
  );
}

/**
 * The conversation so far. Replies can hold text, tool steps, approvals and
 * components the agent drew. The list follows new content while the reader
 * is at the bottom and stays put when they have scrolled up.
 */
export function MessageList(props: MessageListProps) {
  const { thread, replyActions } = props;
  const list = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  // A help chat kept beside the conversation changes `thread.asides` and nothing a reader follows: the list stays where it is.
  const shown = thread.messages;
  useEffect(() => {
    const element = list.current;
    if (element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [shown, thread.status]);

  // What the toolbars need beyond the thread. Ratings and help chats are held here only when no one keeps them in the thread.
  const [ownRatings, setOwnRatings] = useState<Record<number, ChatMessage["rating"]>>({});
  const [ownAsides, setOwnAsides] = useState<Record<string, ChatThread>>({});
  const [speaking, setSpeaking] = useState<number | undefined>(undefined);
  const [help, setHelp] = useState<{ messageId: number; anchor: HTMLButtonElement } | undefined>(undefined);
  const speech = replyActions?.speech;
  const stopSpeaking = () => {
    speech?.cancelSpeech?.();
    setSpeaking(undefined);
  };
  // Reading stops when the list goes away, and a help chat about a reply that is gone closes.
  const cancel = useRef(speech?.cancelSpeech);
  cancel.current = speech?.cancelSpeech;
  const reading = useRef(false);
  reading.current = speaking !== undefined;
  useEffect(() => () => {
    if (reading.current) cancel.current?.();
  }, []);
  const helpGone = help !== undefined && !shown.some((m) => m.id === help.messageId);
  useEffect(() => {
    if (helpGone) setHelp(undefined);
  }, [helpGone]);
  const closeHelp = () => {
    const anchor = help?.anchor;
    setHelp(undefined);
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
  };
  const asides = props.onAside ? (thread.asides ?? {}) : ownAsides;
  const toolsFor = (message: ChatMessage): ReplyTools => ({
    rating: props.onRate ? message.rating : ownRatings[message.id],
    speaking: speaking === message.id,
    helpOpen: help?.messageId === message.id,
    helpKept: !!asides[String(message.id)],
    rate(rating) {
      if (props.onRate) props.onRate(message.id, rating);
      else setOwnRatings((all) => ({ ...all, [message.id]: rating }));
    },
    speak() {
      if (!speech?.speak) return;
      speech.cancelSpeech?.();
      setSpeaking(message.id);
      void speech.speak(speakableText(replyText(message))).finally(() => setSpeaking((now) => (now === message.id ? undefined : now)));
    },
    stopSpeaking,
    // One help chat at a time: opening another closes the one that is open, and pressing the open one's button closes it.
    help: replyActions?.help ? (button) => setHelp((open) => (open?.messageId === message.id ? undefined : { messageId: message.id, anchor: button })) : undefined,
  });
  const onContinue = replyActions?.help?.onContinue ?? props.onContinue;
  const latestReply = thread.messages.findLast((m) => m.role === "assistant")?.id;

  const list_ = (
    <div
      ref={list}
      className="sf-chat-list"
      role="log"
      aria-label={props.label ?? "Conversation"}
      aria-live="polite"
      tabIndex={0}
      onScroll={(event) => {
        const element = event.currentTarget;
        pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
      }}
    >
      {thread.messages.length === 0 && props.empty && <div className="sf-chat-empty">{props.empty}</div>}
      {thread.messages.map((message) => (
        <MessageItem key={message.id} {...props} message={message} latest={message.id === latestReply} tools={replyActions && message.role === "assistant" ? toolsFor(message) : undefined} />
      ))}
    </div>
  );
  const about = help && replyActions?.help ? thread.messages.find((m) => m.id === help.messageId) : undefined;
  const all = (
    <>
      {list_}
      {help && about && replyActions?.help && (
        <MiniChat
          key={help.messageId}
          help={replyActions.help}
          about={replyContext(thread, help.messageId)}
          reply={replyRef(thread, about, props.aboutMessageId)}
          catalog={props.catalog}
          renderers={props.renderers}
          initialThread={asides[String(help.messageId)]}
          onThreadChange={(mini) => {
            if (props.onAside) props.onAside(help.messageId, mini);
            else setOwnAsides((kept) => ({ ...kept, [String(help.messageId)]: mini }));
          }}
          onContinue={onContinue}
          onClose={closeHelp}
          replyActions={replyActions}
          anchor={help.anchor}
          within={list.current}
        />
      )}
    </>
  );
  return props.resolveImage ? <ImageResolverProvider resolve={props.resolveImage}>{all}</ImageResolverProvider> : all;
}

export interface SuggestionsProps {
  items: string[];
  onPick(text: string): void;
}

/** Things the person might say next, one press each. */
export function Suggestions({ items, onPick }: SuggestionsProps) {
  if (items.length === 0) return null;
  return (
    <div className="sf-chat-suggestions" role="group" aria-label="Suggestions">
      {items.map((item) => (
        <button key={item} type="button" className="sf-button" onClick={() => onPick(item)}>
          {item}
        </button>
      ))}
    </div>
  );
}

/**
 * How full the agent's context is, and what the conversation has cost when
 * known. With `empty`, those words are shown while the context is not known;
 * without it nothing is.
 */
export function UsageGauge({ usage, empty }: { usage: ChatUsage | undefined; empty?: string }) {
  if (!usage || usage.contextLimit <= 0) return empty ? <p className="sf-chat-usage">{empty}</p> : null;
  const share = Math.min(1, usage.contextTokens / usage.contextLimit);
  return (
    <p className="sf-chat-usage">
      <meter min={0} max={1} high={0.8} value={share} aria-label="Context used" />
      <span>
        {Math.round(share * 100)}% of context used
        {usage.costUsd !== undefined ? ` · $${usage.costUsd.toFixed(2)}` : ""}
      </span>
    </p>
  );
}

/**
 * Where "Continue in chat" lands by default: the message from a help chat is put in the composer, unsent, under a
 * chip saying where it came from, until the person sends it or removes the chip. Give `handleRef` and `context` to
 * the `Composer`, `onContinue` to the `MessageList`, and call `sent` when a message goes.
 */
export function useHandoffDraft(given?: Ref<ComposerHandle>) {
  const composer = useRef<ComposerHandle>(null);
  useImperativeHandle(given, () => ({ attach: (files) => composer.current?.attach(files) ?? Promise.resolve(), focus: () => composer.current?.focus(), draft: (text) => composer.current?.draft(text) }), []);
  const [handed, setHanded] = useState(false);
  const context: ComposerContext[] = handed ? [{ id: "handoff", label: "From the help chat", detail: "not sent yet", onClear: () => setHanded(false) }] : [];
  // One function for the page's life: the message list passes it to every reply, and a new one would draw them all again.
  const onContinue = useCallback((handoff: ReplyHandoff) => {
    composer.current?.draft(handoff.text);
    composer.current?.focus();
    setHanded(true);
  }, []);
  return { handleRef: composer, context, onContinue, sent: () => setHanded(false) };
}

export interface ChatProps {
  /** How a parent step's line reads (`MessageListProps.workLines`). */
  workLines?: WorkLines;
  /** Any agent runtime behind the AgentBackend interface. */
  agent: AgentBackend;
  /** The catalog agent-drawn components are checked against. Defaults to the analytics catalog. */
  catalog?: Catalog;
  renderers?: Record<string, ComponentRenderer>;
  agentId?: string;
  /** Limit the agent to the data in this saved context pack. */
  contextPackId?: string;
  /** Who is using the chat, from the host's sign-in; recorded on approval answers and surface events. */
  user?: ChatActor;
  /** Where to keep the conversation across reloads (`browserStorage()` from `@surfaces-ui/state`, or your own). */
  storage?: UseChatOptions["storage"];
  storageKey?: string;
  /** Tables and columns attached to the message being written, when the host holds them (see `Composer`). */
  references?: DataRef[];
  onReferencesChange?(references: DataRef[]): void;
  /** The thread to open with: a saved or written conversation. Read once. */
  initialThread?: ChatThread;
  /** Told the thread after every change, so a host can save it or build from what was drawn. */
  onThreadChange?(thread: ChatThread): void;
  /**
   * Told what a person does in a drawn component as they do it (a view
   * added, a field changed, a filter set). The chat already keeps these and
   * gives them to the agent with its next turn; this is for a host that
   * wants them too.
   */
  onContext?: MessageListProps["onContext"];
  /** Offered before the first message. */
  starters?: string[];
  placeholder?: string;
  /** How an image an agent named is drawn; see `MessageListProps.resolveImage`. */
  resolveImage?: ImageResolver;
  /** Turns files a person drops, pastes or picks into data or attachments; see `ComposerProps.attachFiles`. Without it there is no upload. */
  attachFiles?(files: File[]): Promise<AttachResult[]>;
  /** What the file picker offers; see `ComposerProps.accept`. */
  accept?: string;
  /** Widens the drop target beyond the composer; see `ComposerProps.dropTarget`. */
  dropTarget?: ComposerProps["dropTarget"];
  /** Hands files in from outside; see `ComposerProps.handleRef`. */
  composerRef?: Ref<ComposerHandle>;
  /** The agent, model, skills and connectors a person chose, sent with each turn; with `onSettingsChange` the composer offers them. */
  settings?: ChatSettings;
  onSettingsChange?(settings: ChatSettings): void;
  /** What the agent offers (`DescribeAgents`), for the composer's menus. */
  agents?: AgentInfo[];
  /** Where models run, when the host can reach several: the Model menu groups models by provider. */
  providers?: ChatProvider[];
  onManageProviders?(): void;
  /**
   * A toolbar under each finished reply (`ReplyActions`): thumbs, read aloud, copy, feedback, and a help chat about the
   * reply. Ratings and help chats are kept in the thread. "Continue in chat" puts the message in the composer, unsent,
   * unless `help.onContinue` takes it.
   */
  replyActions?: ReplyActions;
  /** Shown when the thread is empty. */
  empty?: string;
  /** Height of the whole chat. A number is px. Defaults to 640. */
  height?: number | string;
  className?: string;
}

/**
 * A complete chat: the conversation, suggestions and the composer. Agent
 * replies stream in as Markdown, with tool steps, approvals and any catalog
 * component (charts, tables, pivots, model diagrams, decision cards) drawn
 * inline. Data components need a DataSourceProvider above the chat.
 */
export function Chat(props: ChatProps) {
  const catalog = props.catalog ?? analyticsCatalog;
  const renderers = props.renderers ?? lazyAnalyticsRenderers;
  const chat = useChat(props.agent, { catalog, agentId: props.agentId, contextPackId: props.contextPackId, user: props.user, storage: props.storage, storageKey: props.storageKey, initial: props.initialThread, settings: props.settings });
  const { thread } = chat;
  // Told on a change of thread only: a host passing a new function each render must not be told again (and set state in a loop).
  const onThreadChange = useRef(props.onThreadChange);
  onThreadChange.current = props.onThreadChange;
  useEffect(() => onThreadChange.current?.(thread), [thread]);
  const suggestions = thread.messages.length === 0 ? (props.starters ?? []) : thread.status === "idle" ? thread.suggestions : [];
  const handoff = useHandoffDraft(props.composerRef);
  return (
    <section className={["sf-chat", props.className].filter(Boolean).join(" ")} style={{ height: props.height ?? 640 }} aria-label="Chat">
      <MessageList thread={thread} catalog={catalog} renderers={renderers} onAction={chat.act} onAnswer={chat.answer} onControl={chat.control} workLines={props.workLines} onReport={chat.report} onProblem={chat.problem} onContext={props.onContext} empty={props.empty} resolveImage={props.resolveImage} replyActions={props.replyActions} onRate={chat.rate} onAside={chat.aside} onContinue={handoff.onContinue} />
      <Suggestions items={suggestions} onPick={(text) => chat.send(text)} />
      <Composer
        agents={props.agents}
        settings={props.settings}
        onSettingsChange={props.onSettingsChange}
        providers={props.providers}
        onManageProviders={props.onManageProviders}
        references={props.references}
        onReferencesChange={props.onReferencesChange}
        attachFiles={props.attachFiles}
        accept={props.accept}
        dropTarget={props.dropTarget}
        handleRef={handoff.handleRef}
        context={handoff.context}
        onSend={(text, references, attachments) => {
          handoff.sent();
          chat.send(text, references, attachments);
        }} onStop={chat.stop} streaming={thread.status === "streaming"} placeholder={thread.status === "waiting" ? "Answer above, or type to say something else" : props.placeholder} />
      <UsageGauge usage={thread.usage} />
    </section>
  );
}
