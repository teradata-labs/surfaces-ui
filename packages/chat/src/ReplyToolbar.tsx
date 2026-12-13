import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { ChatIcon, type ChatIconName } from "./icons.js";
import { FEEDBACK_REASONS, type FeedbackReason, type ReplyActions, type ReplyFeedback, type ReplyRef } from "./reply.js";
import type { ReplyRating } from "./thread.js";

export interface ReplyToolbarProps {
  /** Which reply, for the callbacks. */
  reply: ReplyRef;
  /** The reply's words (`replyText`): what Copy copies and Read aloud reads. With none, neither button is drawn. */
  text: string;
  /** What the person asked, kept with feedback only when they tick the box. */
  question?: string;
  /** What the host supports; a button is drawn only for an entry that is given. */
  actions: ReplyActions;
  /** The reply's rating now. */
  rating?: ReplyRating;
  /** The person pressed a thumb: the new rating, or nothing when they took it back. */
  onRate?(rating: ReplyRating | undefined): void;
  /** This reply is being read aloud, so the button is Stop. */
  speaking?: boolean;
  onSpeak?(): void;
  onStopSpeaking?(): void;
  /** The help chat about this reply is open. */
  helpOpen?: boolean;
  /** A help chat about this reply was kept, so the button says there is one to go back to. */
  helpKept?: boolean;
  /** The help button was pressed; it is handed over so the chat can be placed by it and focus can come back to it. */
  onHelp?(button: HTMLButtonElement): void;
}

interface Tool {
  id: string;
  icon: ChatIconName;
  label: string;
  title?: string;
  pressed?: boolean;
  expanded?: boolean;
  popup?: "dialog";
  kept?: boolean;
  /** Doing something now (reading, just copied, feedback given): drawn like a pressed button, and said by its label. */
  active?: boolean;
  press(button: HTMLButtonElement): void;
}

/**
 * What a person can do about one finished reply, as a row of named icon buttons under it: rate it good or poor, have
 * it read aloud, copy it, say more about it, and ask about it. One stop for Tab; the arrow keys, Home and End move
 * along it. A pressed thumb is said (`aria-pressed`) and drawn filled inside a border, never by colour alone.
 */
export function ReplyToolbar(props: ReplyToolbarProps) {
  const { reply, text, actions, rating } = props;
  const uid = useId();
  const row = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [comment, setComment] = useState("");
  const [include, setInclude] = useState(false);
  const commentBox = useRef<HTMLTextAreaElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  useEffect(() => {
    if (form) commentBox.current?.focus({ preventScroll: true });
  }, [form]);

  const rate = (next: ReplyRating) => {
    const value = rating === next ? undefined : next;
    props.onRate?.(value);
    actions.onRate?.(reply, value);
    // A poor rating is worth a word about why, where the host takes one.
    if (value === "poor" && actions.onFeedback && !recorded) setForm(true);
  };
  const copy = async () => {
    try {
      if (typeof actions.copy === "function") await actions.copy(text);
      else await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // A clipboard the page may not write to: nothing was copied, and nothing says it was.
    }
  };

  const tools: Tool[] = [];
  if (actions.onRate) {
    tools.push({ id: "good", icon: "like", label: "Good reply", pressed: rating === "good", press: () => rate("good") });
    tools.push({ id: "poor", icon: "dislike", label: "Poor reply", pressed: rating === "poor", press: () => rate("poor") });
  }
  if (actions.speech?.speak && text) {
    if (props.speaking) tools.push({ id: "speak", icon: "stop", label: "Stop reading", active: true, press: () => props.onStopSpeaking?.() });
    else tools.push({ id: "speak", icon: "readAloud", label: "Read aloud", press: () => props.onSpeak?.() });
  }
  if (actions.copy && text) tools.push({ id: "copy", icon: copied ? "check" : "copy", label: copied ? "Copied" : "Copy", active: copied, press: () => void copy() });
  if (actions.onFeedback) {
    tools.push({
      id: "feedback",
      icon: "feedback",
      label: recorded ? "Give feedback, already given once" : "Give feedback",
      title: recorded ? "Feedback recorded. Give more" : "Give feedback",
      active: recorded && !form,
      expanded: form,
      press: () => {
        setForm((open) => !open);
      },
    });
  }
  if (actions.help && props.onHelp) {
    tools.push({
      id: "help",
      icon: "help",
      label: props.helpKept ? "Ask about this reply, with your earlier questions" : "Ask about this reply",
      title: props.helpKept ? "Ask about this reply (your earlier questions are kept)" : "Ask about this reply",
      expanded: !!props.helpOpen,
      popup: "dialog",
      kept: props.helpKept,
      press: (button) => props.onHelp?.(button),
    });
  }
  if (tools.length === 0) return null;
  const current = Math.min(active, tools.length - 1);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(row.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const step = event.key === "ArrowRight" ? (rtl ? -1 : 1) : event.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : step ? (at + step + buttons.length) % buttons.length : -1;
    if (next < 0) return;
    event.preventDefault();
    setActive(next);
    buttons[next]?.focus();
  };

  const closeForm = () => {
    setForm(false);
    // Opened by a poor rating or by its own button: focus goes back to the button either way.
    row.current?.querySelector<HTMLButtonElement>('[data-tool="feedback"]')?.focus();
  };
  const send = () => {
    const feedback: ReplyFeedback = {
      reply,
      ...(rating ? { rating } : {}),
      reasons,
      comment: comment.trim(),
      includeContent: include,
      ...(include ? { question: props.question ?? "", text } : {}),
      at: new Date().toISOString(),
    };
    actions.onFeedback?.(feedback);
    setReasons([]);
    setComment("");
    setInclude(false);
    setRecorded(true);
    closeForm();
  };

  return (
    <div className="sf-chat-reply-tools">
      <div ref={row} className="sf-chat-reply-toolbar" role="toolbar" aria-label="About this reply" onKeyDown={onKeyDown}>
        {tools.map((tool, index) => (
          <button
            key={tool.id}
            type="button"
            className="sf-chat-reply-tool"
            data-tool={tool.id}
            data-kept={tool.kept || undefined}
            data-active={tool.active || undefined}
            tabIndex={index === current ? 0 : -1}
            aria-label={tool.label}
            title={tool.title ?? tool.label}
            aria-pressed={tool.pressed}
            aria-expanded={tool.expanded}
            aria-haspopup={tool.popup}
            aria-controls={tool.id === "feedback" && form ? `${uid}-form` : undefined}
            onFocus={() => setActive(index)}
            onClick={(event) => tool.press(event.currentTarget)}
          >
            <ChatIcon name={tool.icon} />
          </button>
        ))}
      </div>
      <span className="sf-a2-visually-hidden" role="status">
        {copied ? "Copied." : ""}
      </span>
      {recorded && !form && (
        <p className="sf-chat-reply-note" role="status">
          Feedback recorded.
        </p>
      )}
      {form && (
        <form
          id={`${uid}-form`}
          className="sf-chat-feedback"
          aria-label="Feedback on this reply"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            closeForm();
          }}
        >
          <fieldset className="sf-chat-feedback-reasons">
            <legend>What about it?</legend>
            {FEEDBACK_REASONS.map((reason) => (
              <label key={reason.id} className="sf-chat-option">
                <input type="checkbox" checked={reasons.includes(reason.id)} onChange={(event) => setReasons((all) => (event.target.checked ? [...all, reason.id] : all.filter((r) => r !== reason.id)))} />
                <span>{reason.label}</span>
              </label>
            ))}
          </fieldset>
          <label className="sf-chat-feedback-comment" htmlFor={`${uid}-comment`}>
            In your words
          </label>
          <textarea ref={commentBox} id={`${uid}-comment`} className="sf-chat-feedback-text" rows={3} value={comment} onChange={(event) => setComment(event.target.value)} />
          <label className="sf-chat-option">
            <input type="checkbox" checked={include} onChange={(event) => setInclude(event.target.checked)} />
            <span>Include the question and this reply</span>
          </label>
          <div className="sf-chat-actions-row">
            <button type="submit" className="sf-button" data-variant="primary" disabled={reasons.length === 0 && !comment.trim()}>
              Send feedback
            </button>
            <button type="button" className="sf-button" onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
