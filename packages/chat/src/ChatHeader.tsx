import { type FormEvent, useEffect, useRef, useState } from "react";
import { ChatMenuButton, ChatMenuGroup, ChatMenuItem } from "./Menu.js";
import { ChatIcon } from "./icons.js";
import type { ChatSessionSummary } from "./sessions.js";

export interface ChatHeaderProps {
  /** The open conversation's name. */
  title: string;
  /** Rename the open conversation. Without it the title is words only; a conversation not saved yet has none. */
  onRename?(title: string): void;
  /** Saved conversations, most recent first: the Conversations menu shows the first few. Without it there is no menu. */
  sessions?: ChatSessionSummary[];
  /** The conversation open now. */
  current?: string;
  onOpen?(id: string): void;
  onNew?(): void;
  /** "View all…": every conversation, in its panel. */
  onAllSessions?(): void;
  /** How many things this conversation has made. Without `onArtifacts` nothing is shown. */
  artifactCount?: number;
  /** Open what this conversation has made, in its panel. */
  onArtifacts?(): void;
  /** How many conversations the menu lists before "View all…". Default 5. */
  limit?: number;
}

/**
 * A bar along the top of a conversation: which conversation this is (and its name to change), the way to another
 * or a new one, and what this one has made. It is the short way to the panels on the rail: a few recent
 * conversations in a menu (History), then "View all…". The menu is not called Conversations: the rail's button for
 * the whole list has that name, and two controls with one name cannot be told apart by it.
 */
export function ChatHeader({ title, onRename, sessions, current, onOpen, onNew, onAllSessions, artifactCount = 0, onArtifacts, limit = 5 }: ChatHeaderProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const input = useRef<HTMLInputElement>(null);
  const rename = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  const done = (save: boolean) => {
    const next = draft.trim();
    if (save && next && next !== title) onRename?.(next);
    setEditing(false);
    // Focus goes back to where renaming started.
    requestAnimationFrame(() => rename.current?.focus());
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    done(true);
  };
  const recent = (sessions ?? []).slice(0, limit);
  return (
    <header className="sf-chat-header">
      {editing ? (
        <form className="sf-chat-header-rename" onSubmit={submit}>
          <label className="sf-a2-visually-hidden" htmlFor="sf-chat-header-title">
            Conversation name
          </label>
          <input id="sf-chat-header-title" ref={input} className="sf-input" value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && done(false)} />
          <button type="submit" className="sf-button" data-variant="primary">
            Save
          </button>
          <button type="button" className="sf-button" onClick={() => done(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          <h2 className="sf-chat-header-title" title={title}>
            {title}
          </h2>
          {onRename && (
            <button
              ref={rename}
              type="button"
              className="sf-chat-tool"
              onClick={() => {
                setDraft(title);
                setEditing(true);
              }}
            >
              Rename
            </button>
          )}
        </>
      )}
      <span className="sf-chat-header-tools">
        {onArtifacts && (
          // Named by the words it shows, so a person who says what they see presses it; the rest is for a screen reader.
          <button type="button" className="sf-chat-tool" title="What this conversation has made" onClick={onArtifacts}>
            <ChatIcon name="artifact" />
            <span>Artifacts</span> <span className="sf-chat-header-count">{artifactCount}</span>{" "}
            <span className="sf-a2-visually-hidden">made in this conversation</span>
          </button>
        )}
        {sessions && onOpen && (
          <ChatMenuButton label="History" icon="sessions" className="sf-chat-header-menu">
            {(close) => (
              <>
                <ChatMenuGroup label={recent.length > 0 ? "Recent" : "Conversations"}>
                  {recent.length === 0 && <p className="sf-chat-panel-note">None saved yet. This one is kept once the agent answers.</p>}
                  {recent.map((s) => (
                    <ChatMenuItem
                      key={s.id}
                      role="radio"
                      checked={s.id === current}
                      onSelect={() => {
                        close();
                        if (s.id !== current) onOpen(s.id);
                      }}
                    >
                      {s.title}
                    </ChatMenuItem>
                  ))}
                </ChatMenuGroup>
                {onAllSessions && (
                  <button
                    type="button"
                    className="sf-chat-menu-more"
                    onClick={() => {
                      close();
                      onAllSessions();
                    }}
                  >
                    {(sessions.length > recent.length ? `View all ${sessions.length}…` : "Search and manage…")}
                  </button>
                )}
              </>
            )}
          </ChatMenuButton>
        )}
        {onNew && (
          <button type="button" className="sf-chat-tool" title="Start a new conversation; this one is kept" onClick={onNew}>
            <ChatIcon name="plus" />
            New
          </button>
        )}
      </span>
    </header>
  );
}
