import { Button, TextField } from "@surfaces-ui/components";
import { type Catalog, type DeckDocument, type DocumentData, deckEditPrompt, deckEditRequest, editDeck, editDocumentData, parseDeckEdits } from "@surfaces-ui/document";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";

/** One turn sent to a model: what it is told, then the conversation, the last message the person's. */
export interface DeckAskRequest {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}

/** A model's answer, with the name of what answered where the host knows it. */
export interface DeckAnswer {
  text: string;
  /** What answered, in words a person reads ("claude-sonnet-5-5", "Claude, default model"). Shown under the answer. */
  model?: string | undefined;
}

/**
 * A host's model: given a request, resolves with the model's text, or with the text and the name of what answered.
 * The host decides which model and how it is reached.
 */
export type DeckAsk = (request: DeckAskRequest) => Promise<string | DeckAnswer>;

export interface DeckChatProps {
  deck: DeckDocument;
  /** The id of the slide in view: what "this slide" means. */
  current: string;
  catalog: Catalog;
  images?: readonly { name: string; shows: string }[];
  ask: DeckAsk;
  /** Called with the deck after the model's edits, all of which the catalog accepted. */
  onChange(deck: DeckDocument): void;
  /**
   * The rows the deck keeps, and what is told when the model changes them. With both, the model is shown the tables
   * and may add one, replace one or take one away; without, it changes the deck only.
   */
  data?: DocumentData | undefined;
  onData?: ((data: DocumentData) => void) | undefined;
}

interface Said {
  who: "you" | "agent";
  text: string;
  /** What was changed, or why nothing was. */
  note?: string;
  error?: boolean;
  /** What answered, where the host said. */
  model?: string;
}

/** How many earlier requests and answers go with a new one: enough for "make it shorter", not the whole afternoon. */
const REMEMBERED = 6;

/**
 * A conversation that edits a deck: a person says what to change, a model answers with `DeckEdit`s, and they are
 * applied with `editDeck` as every control of `DeckEditor` is. Edits the catalog refuses go back to the model once
 * to be corrected; if they are refused again nothing is changed and the reason is shown. The model sees the deck and
 * the slide in view on every request.
 */
export function DeckChat({ deck, current, catalog, images, ask, onChange, data, onData }: DeckChatProps) {
  const withData = Boolean(onData);
  const [thread, setThread] = useState<Said[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const system = useMemo(() => deckEditPrompt(catalog, { ...(images ? { images } : {}), data: withData }), [catalog, images, withData]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In braces: an effect that returned what scrollIntoView does would hand React something to call as its cleanup.
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [thread, busy]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const request = draft.trim();
    if (!request || busy) return;
    setDraft("");
    setBusy(true);
    const before = thread;
    setThread([...before, { who: "you", text: request }]);
    const answer = (said: Omit<Said, "who">) => setThread((now) => [...now, { who: "agent", ...said }]);
    try {
      const messages: DeckAskRequest["messages"] = [
        ...before.slice(-REMEMBERED).map((said) => ({ role: said.who === "you" ? ("user" as const) : ("assistant" as const), content: said.text })),
        { role: "user", content: deckEditRequest(deck, current, request, withData ? (data ?? { tables: {} }) : undefined) },
      ];
      let refusedBefore = "";
      let refusedBy: { model?: string } = {};
      for (let attempt = 0; attempt < 2; attempt++) {
        const answered = await ask({ system, messages });
        const text = typeof answered === "string" ? answered : answered.text;
        const by = typeof answered === "string" ? undefined : answered.model?.trim() || undefined;
        const model = by ? { model: by } : {};
        const read = parseDeckEdits(text);
        const problem = "error" in read ? read.error : undefined;
        const result = "error" in read ? undefined : editDeck(deck, read.edits, catalog);
        // The rows: a table whole or a table gone, and only where the host keeps rows a model may change.
        const rows = "error" in read ? [] : read.data;
        const unknown = rows.find((edit) => edit.op !== "table" && edit.op !== "remove");
        const tables = rows.length === 0 ? undefined : !onData ? undefined : unknown ? undefined : editDocumentData(data, rows);
        const rowsRefused = rows.length === 0 ? [] : !onData ? ["data: this deck's rows cannot be changed here."] : unknown ? [`data: "${String(unknown.op)}" is not a change to make here. Use "table" or "remove".`] : tables!.issues.map((issue) => `data${issue.path}: ${issue.message}`);
        const refused = problem ?? [...(result?.issues.map((issue) => `${issue.path}: ${issue.message}`) ?? []), ...rowsRefused].join("\n");
        if (!("error" in read) && result && refused === "") {
          // The rows first, so a chart set in the same answer finds its table.
          if (tables) onData?.(tables.data);
          if (read.edits.length > 0) onChange(result.deck);
          const count = read.edits.length + rows.length;
          answer({ text: read.say || (count > 0 ? "Done." : "Nothing to change."), ...(count > 0 ? { note: `${count} ${count === 1 ? "change" : "changes"} made.` } : {}), ...model });
          return;
        }
        refusedBefore = refused;
        refusedBy = model;
        messages.push({ role: "assistant", content: text }, { role: "user", content: `Nothing was changed, because:\n${refused}\n\nAnswer again with all the edits, corrected.` });
      }
      answer({ text: "I could not make that change.", note: refusedBefore, error: true, ...refusedBy });
    } catch (error) {
      answer({ text: "The model could not be reached.", note: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sf-deck-chat">
      <div className="sf-deck-chat-thread" role="log" aria-label="Conversation about this deck">
        {thread.length === 0 ? <p className="sf-deck-chat-empty">Say what to change: "make this slide a words-and-picture slide", "add a closing slide with three next steps", "shorten every title".</p> : null}
        {thread.map((said, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a thread only grows at its end.
          <div key={index} className="sf-deck-chat-said" data-who={said.who}>
            <p>{said.text}</p>
            {said.note ? (
              <p className="sf-deck-chat-note" data-error={said.error ? "" : undefined}>
                {said.note}
              </p>
            ) : null}
            {said.model ? <p className="sf-deck-chat-note">Answered by {said.model}.</p> : null}
          </div>
        ))}
        {busy ? (
          <p className="sf-deck-chat-note" role="status">
            Working on it…
          </p>
        ) : null}
        <div ref={end} />
      </div>
      <form className="sf-deck-chat-form" onSubmit={send}>
        <TextField
          label="What to change"
          hideLabel
          rows={2}
          placeholder="What to change"
          value={draft}
          onChange={setDraft}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) event.currentTarget.form?.requestSubmit();
          }}
        />
        <Button type="submit" variant="primary" busy={busy} disabled={!draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
