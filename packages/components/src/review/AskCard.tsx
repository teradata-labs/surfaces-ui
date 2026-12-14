import { databaseIcon, uploadIcon } from "@surfaces-ui/icons";
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "../controls/Button.js";
import { ChoiceCards } from "../controls/Choices.js";
import type { OnContext } from "../controls/context.js";
import { Dialog } from "../controls/Dialog.js";
import { TextField } from "../controls/Fields.js";
import { OutlineIcon } from "../controls/OutlineIcon.js";
import { label as text } from "../locale/locale.js";
import { CodeBlock, HighlightedCode } from "../text/Markdown.js";

export type AskKind = "answer" | "choice" | "file" | "connector" | "approval" | "review";
export type AskAction = "send" | "skip" | "choose" | "approve" | "reject" | "request_changes" | "connect" | "continue" | "attach";

/** What the person did. One shape for every kind, so one path carries every answer. File names only, never contents. */
export interface AskAnswer {
  kind: AskKind;
  action: AskAction;
  /** The words sent, the label of the option chosen, or "workspace" for files from the workspace. */
  value?: string;
  /** The reason with a rejection or a request for changes. */
  note?: string;
  /** The id of the option chosen ("other" for Something else). */
  choice?: string;
  /** The names of the files attached. */
  files?: string[];
}

/** How a settled card is shown: what the person did, without the kind. */
export type AskSettled = Omit<AskAnswer, "kind">;

export interface AskOption {
  id: string;
  label: string;
  description?: string;
}

export interface AskCardProps {
  kind: AskKind;
  /** The one clear question, or for a connector what to connect and why. */
  question: string;
  /**
   * Who asks, named in the title as the host names it ("Data agent needs an answer"). Any agent or harness; left out,
   * the title names no one ("An answer is needed").
   */
  asker?: { name: string };
  /** Replaces the title made from the asker's name ("Data agent needs an answer"). */
  title?: string;
  /** In a run: where this step stands ("Step 1 of 2") and the run's name. In a chat leave both out. */
  step?: string;
  run?: string;
  /** The DOM id, so an `AskPointer` can scroll to the card and focus it. */
  id?: string;

  // answer
  placeholder?: string;
  // choice
  options?: AskOption[];
  /** Adds "Something else…", which opens a text box. */
  allowOther?: boolean;
  // file
  /** The kinds of file asked for, as extensions ("PDF", "CSV"). Left out: everything chat attachments take. */
  types?: string[];
  maxSizeMb?: number;
  multiple?: boolean;
  /** Offers "From workspace files"; pressing it answers with `attach` and the value "workspace". */
  workspaceFiles?: boolean;
  /** Gets the files a person chose, to upload them. The card never uploads. */
  onFiles?(files: File[]): void;
  // connector
  connector?: { name: string; connected?: boolean };
  // approval
  sql?: string;
  statements?: number;
  engine?: string;
  /** Why it is held: "Held by Safe defaults: writes need a review". */
  held?: string;
  /** The agent cut the SQL short. */
  truncated?: boolean;
  // review
  summary?: string[];

  /** Told what the person did. Not told twice for one card. */
  onAnswer(answer: AskAnswer): void;
  onContext?: OnContext;
  /** The answer is on its way: the buttons wait, keep focus and say so. */
  busy?: boolean;
  /** Something went wrong sending it, in plain words. */
  error?: string;
  /** Already answered: the card is shown settled and read-only. */
  settled?: AskSettled;
  className?: string;
}

/** The SQL is shown whole in the card up to this many lines and characters; past it the card offers the full text in a dialog. */
export const ASK_SQL_LINES = 12;
export const ASK_SQL_CHARS = 1200;

const TITLE_KEY = { answer: "ask.needsAnswer", file: "ask.needsAnswer", choice: "ask.needsDecision", approval: "ask.needsDecision", review: "ask.needsDecision", connector: "ask.needsConnection" } as const;

const article = (word: string) => (/^[A-Z0-9]+$/.test(word) ? (/^[AEFHILMNORSX]/.test(word) ? "an" : "a") : /^[aeiou]/i.test(word) ? "an" : "a");
const listOf = (types: string[]) => (types.length === 1 ? `${article(types[0] ?? "")} ${types[0]}` : `${types.slice(0, -1).join(", ")} or ${types[types.length - 1]} files`);

/** What a settled card says, as the person's own act. */
export function askSettledText(settled: AskSettled): string {
  const { action, value, note, files } = settled;
  switch (action) {
    case "send":
    case "choose":
      return text("ask.answered", { what: value ?? "" });
    case "skip":
      return text("ask.skipped");
    case "approve":
      return text("ask.approved");
    case "reject":
      return note ? text("ask.rejectedWith", { note }) : text("ask.rejected");
    case "request_changes":
      return note ? text("ask.changesRequestedWith", { note }) : text("ask.changesRequested");
    case "continue":
      return text("ask.continued");
    case "attach":
      return text("ask.attached", { names: files?.join(", ") || (value ?? "") });
    default:
      return text("ask.answered", { what: value ?? "" });
  }
}

/**
 * A question an agent or a step of a run asks a person. The run waits and never blocks, and whatever the kind, one
 * answer path: `onAnswer` is told what the person did. The kinds: `answer` (words, or "I don't know"), `choice`
 * (cards, with an optional Something else), `file` (handed to the host, never uploaded here), `connector`,
 * `approval` (a held action, its SQL, why it is held) and `review` (a result to check). The header is a title
 * that names who asks; a run adds a source line. Once answered the card shows what was answered, read-only. SQL too
 * long to read in the card is opened in full in a dialog, where it is approved or rejected; it is never a forced reject.
 */
export function AskCard(props: AskCardProps) {
  const { kind, question, asker, step, run, onAnswer, onContext, busy, error } = props;
  const uid = useId();
  const titleId = `${uid}-title`;
  const helpId = `${uid}-help`;
  const [sent, setSent] = useState<AskSettled | undefined>();
  // While the answer is being sent the card keeps its controls, so the button pressed can show it is working; it settles
  // once sending ends without an error.
  const settled = props.settled ?? (error || busy ? undefined : sent);
  // Which button was pressed, so only it shows progress and the others wait, disabled.
  const [pressed, setPressed] = useState("");

  const [words, setWords] = useState("");
  const [picked, setPicked] = useState("");
  const [other, setOther] = useState("");
  const [needs, setNeeds] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [noteMode, setNoteMode] = useState<"reject" | "request_changes" | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const wordsRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const otherRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const noteRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);

  // A question the agent asked again (new text) starts clean.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the question resets the card.
  useEffect(() => {
    setSent(undefined);
    setPressed("");
    setNoteMode(null);
    setNeeds("");
  }, [question]);

  const send = (answer: AskSettled, settle = true, key: string = answer.action) => {
    if (busy) return;
    setPressed(key);
    onAnswer({ kind, ...answer });
    if (settle) setSent(answer);
    setReviewing(false);
  };

  const connected = props.connector?.connected === true;
  const sql = props.sql ?? "";
  const sqlLines = sql.split("\n");
  const long = kind === "approval" && (sqlLines.length > ASK_SQL_LINES || sql.length > ASK_SQL_CHARS);
  const shownSql = long ? `${sqlLines.slice(0, ASK_SQL_LINES).join("\n").slice(0, ASK_SQL_CHARS)}\n…` : sql;
  const statements = props.statements;
  const sqlFacts = [statements !== undefined ? (statements === 1 ? text("ask.statementOne") : text("ask.statements", { count: statements })) : "", props.engine ?? ""].filter(Boolean).join(" · ");

  // ---- file ----
  const types = props.types ?? [];
  const accept = types.length ? types.map((t) => `.${t.toLowerCase().replace(/^\./, "")}`).join(",") : undefined;
  const takeFiles = (list: FileList | File[] | null) => {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const picks = props.multiple ? chosen : chosen.slice(0, 1);
    for (const file of picks) {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (types.length && !types.some((t) => t.toLowerCase().replace(/^\./, "") === extension)) return setFileError(text("ask.fileWrongType", { name: file.name, what: listOf(types) }));
      if (props.maxSizeMb !== undefined && file.size > props.maxSizeMb * 1024 * 1024) return setFileError(text("ask.fileTooBig", { name: file.name, size: props.maxSizeMb }));
    }
    setFileError("");
    const names = picks.map((f) => f.name);
    setFiles(names);
    onContext?.({ kind: "file.chosen", summary: `Chose ${names.join(", ")} for “${question}”`, subject: { files: names } });
    props.onFiles?.(picks);
    send({ action: "attach", files: names });
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    if (!busy) takeFiles(event.dataTransfer.files);
  };
  // The whole area opens the file picker to a pointer; Choose file is the same thing for the keyboard.
  const pickFiles = () => {
    if (!busy) fileInput.current?.click();
  };

  // ---- a note with a rejection or a request for changes ----
  const openNote = (mode: "reject" | "request_changes") => {
    setNoteMode(mode);
    setNoteError("");
    queueMicrotask(() => noteRef.current?.focus());
  };
  const sendNote = () => {
    if (!noteMode) return;
    if (!note.trim()) {
      setNoteError(text("ask.noteNeeded"));
      noteRef.current?.focus();
      return;
    }
    send({ action: noteMode, note: note.trim() });
  };

  const noteBox = noteMode ? (
    <TextField ref={noteRef} label={text(noteMode === "reject" ? "ask.noteReject" : "ask.noteChanges")} rows={3} value={note} error={noteError || undefined} onChange={(v) => { setNote(v); setNoteError(""); }} />
  ) : null;

  // The action in flight: the one pressed, or, when the host says it is sending without a press here, the primary one.
  const primaryKey = kind === "answer" ? "send" : kind === "choice" ? "choose" : kind === "file" ? "attach" : kind === "connector" ? (props.connector?.connected ? "continue" : "connect") : (noteMode ?? "approve");
  const inFlight = busy ? pressed || primaryKey : "";
  /** Only the button whose action is being sent shows progress; every other one waits, disabled. */
  const sending = (key: string) => ({ busy: inFlight === key, "aria-disabled": inFlight !== "" && inFlight !== key ? true : undefined });

  const decisionButtons = (inDialog: boolean): ReactNode => {
    const noteAction = kind === "review" ? "request_changes" : "reject";
    if (noteMode) {
      return (
        <>
          <Button variant={noteMode === "reject" ? "danger" : "primary"} {...sending(noteMode)} onClick={sendNote}>
            {text(noteMode === "reject" ? "ask.sendRejection" : "ask.sendChanges")}
          </Button>
          <Button {...sending("back")} onClick={() => setNoteMode(null)}>
            {text("ask.back")}
          </Button>
        </>
      );
    }
    return (
      <>
        {long && !inDialog ? (
          <Button
            variant="primary"
            {...sending("review-sql")}
            onClick={() => {
              onContext?.({ kind: "sql.opened", summary: `Opened the full SQL for “${question}”` });
              setReviewing(true);
            }}
          >
            {text("ask.reviewSql")}
          </Button>
        ) : (
          <Button variant="primary" {...sending("approve")} onClick={() => send({ action: "approve" })}>
            {text("ask.approve")}
          </Button>
        )}
        <Button {...sending("open-note")} onClick={() => openNote(noteAction)}>
          {text(noteAction === "reject" ? "ask.rejectWithNote" : "ask.requestChanges")}
        </Button>
      </>
    );
  };

  // ---- choice ----
  const OTHER = "__other__";
  const options = props.options ?? [];
  const cards = [...options.map((o) => ({ value: o.id, label: o.label, description: o.description })), ...(props.allowOther ? [{ value: OTHER, label: text("ask.somethingElse"), description: undefined }] : [])];
  const chosen = options.find((o) => o.id === picked);
  const pick = (value: string) => {
    setPicked(value);
    setNeeds("");
    const label = value === OTHER ? text("ask.somethingElse") : (options.find((o) => o.id === value)?.label ?? value);
    onContext?.({ kind: "option.picked", summary: `Picked “${label}” for “${question}”`, subject: { choice: value === OTHER ? "other" : value } });
    if (value === OTHER) queueMicrotask(() => otherRef.current?.focus());
  };
  const useChoice = () => {
    if (!picked) {
      setNeeds(text("ask.pickNeeded"));
      root.current?.querySelector<HTMLElement>("input[type=radio]")?.focus();
      return;
    }
    if (picked === OTHER) {
      if (!other.trim()) {
        setNeeds(text("ask.answerNeeded"));
        otherRef.current?.focus();
        return;
      }
      return send({ action: "choose", choice: "other", value: other.trim() });
    }
    send({ action: "choose", choice: picked, value: chosen?.label });
  };

  const sendWords = () => {
    if (!words.trim()) {
      setNeeds(text("ask.answerNeeded"));
      wordsRef.current?.focus();
      return;
    }
    send({ action: "send", value: words.trim() });
  };

  const who = asker?.name.trim() ?? "";
  const title = props.title ?? (who ? text(TITLE_KEY[kind], { who }) : text(`${TITLE_KEY[kind]}.anon` as const));
  const source = step && run ? `${step} · ${run}` : run || step || "";

  const actions: ReactNode = (() => {
    switch (kind) {
      case "answer":
        return (
          <>
            <Button variant="primary" {...sending("send")} onClick={sendWords}>
              {text("ask.send")}
            </Button>
            <Button {...sending("skip")} aria-describedby={helpId} onClick={() => send({ action: "skip" })}>
              {text("ask.skip")}
            </Button>
          </>
        );
      case "choice":
        return (
          <Button variant="primary" {...sending("choose")} onClick={useChoice}>
            {picked ? text(picked === OTHER ? "ask.useOther" : "ask.use", { what: chosen?.label ?? "" }) : text("ask.chooseOne")}
          </Button>
        );
      case "file":
        return (
          <>
            <Button variant="primary" {...sending("attach")} onClick={() => fileInput.current?.click()}>
              {text("ask.chooseFile")}
            </Button>
            {props.workspaceFiles && (
              <Button {...sending("workspace")} onClick={() => send({ action: "attach", value: "workspace" }, true, "workspace")}>
                {text("ask.workspaceFiles")}
              </Button>
            )}
          </>
        );
      case "connector":
        return (
          <>
            {connected ? (
              <Button variant="primary" {...sending("continue")} onClick={() => send({ action: "continue" })}>
                {text("ask.continue")}
              </Button>
            ) : (
              <Button variant="primary" {...sending("connect")} onClick={() => send({ action: "connect" }, false)}>
                {text("ask.connect", { name: props.connector?.name ?? "" })}
              </Button>
            )}
            <Button {...sending("skip")} aria-describedby={helpId} onClick={() => send({ action: "skip" })}>
              {text("ask.skipStep")}
            </Button>
          </>
        );
      default:
        return decisionButtons(false);
    }
  })();

  return (
    <section ref={root} id={props.id} tabIndex={-1} className={["sf-askcard", props.className].filter(Boolean).join(" ")} aria-labelledby={titleId} data-kind={kind} data-settled={settled ? "" : undefined} aria-busy={busy || undefined}>
      <header className="sf-askcard-head">
        <div className="sf-askcard-heading">
          <p className="sf-askcard-title" id={titleId}>
            {title}
          </p>
          {source && <p className="sf-askcard-source">{source}</p>}
          {kind === "approval" && props.held && <p className="sf-askcard-source">{props.held}</p>}
        </div>
      </header>

      <p className="sf-askcard-question">{question}</p>

      {kind === "review" && props.summary && props.summary.length > 0 && (
        <ul className="sf-askcard-summary">
          {props.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}

      {kind === "connector" && props.connector && (
        <p className="sf-askcard-connector" data-connected={connected || undefined}>
          <OutlineIcon className="sf-askcard-icon" drawing={databaseIcon} />
          <span>
            {props.connector.name}
            <span className="sf-askcard-connector-state"> · {text(connected ? "ask.connected" : "ask.notConnected")}</span>
          </span>
        </p>
      )}

      {kind === "approval" && (
        <>
          {sql ? (
            // A compact box, as the design has it: the SQL, then how many statements and where. The full SQL, with Copy, is in the dialog.
            <div className="sf-askcard-sql">
              <pre tabIndex={0} role="region" aria-label={text("ask.heldSql")}>
                <HighlightedCode code={shownSql} language="sql" />
              </pre>
              {sqlFacts && <p className="sf-askcard-sql-facts">{sqlFacts}</p>}
            </div>
          ) : (
            sqlFacts && <p className="sf-askcard-facts">{sqlFacts}</p>
          )}
          {(long || props.truncated) && <p className="sf-askcard-facts">{text(long ? "ask.shortened" : "ask.shortenedByAgent")}</p>}
        </>
      )}

      {settled ? (
        <p className="sf-askcard-settled" role="status">
          {askSettledText(settled)}
        </p>
      ) : (
        <>
          {kind === "answer" && <TextField ref={wordsRef} label={text("ask.yourAnswer")} rows={3} placeholder={props.placeholder} value={words} error={needs || undefined} onChange={(v) => { setWords(v); setNeeds(""); }} />}

          {kind === "choice" && (
            <>
              <ChoiceCards label={question} hideLabel options={cards} value={picked} onChange={pick} columns={1} />
              {picked === OTHER && <TextField ref={otherRef} label={text("ask.otherLabel")} value={other} onChange={(v) => { setOther(v); setNeeds(""); }} />}
              {needs && (
                <p className="sf-askcard-error" role="alert">
                  {needs}
                </p>
              )}
            </>
          )}

          {kind === "file" && (
            <div
              className="sf-askcard-drop"
              data-over={dragOver || undefined}
              aria-busy={busy || undefined}
              onClick={(e) => {
                if (e.target !== fileInput.current) pickFiles();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
              }}
              onDrop={onDrop}
            >
              <OutlineIcon className="sf-askcard-icon sf-askcard-drop-icon" drawing={uploadIcon} />
              <p className="sf-askcard-drop-title">{text("ask.dropHere", { what: types.length ? listOf(types) : text("ask.files") })}</p>
              <p className="sf-askcard-drop-hint">
                {who ? text("ask.asked", { who, what: types.length ? listOf(types) : text("ask.anyFile") }) : text("ask.askedAnon", { what: types.length ? listOf(types) : text("ask.anyFile") })}
                {props.maxSizeMb !== undefined ? ` · ${text("ask.upTo", { size: props.maxSizeMb })}` : ""}
              </p>
              {files.length > 0 && <p className="sf-askcard-drop-files">{files.join(", ")}</p>}
              <input ref={fileInput} type="file" className="sf-visually-hidden" tabIndex={-1} aria-hidden="true" accept={accept} multiple={props.multiple} onChange={(e) => { takeFiles(e.target.files); e.target.value = ""; }} />
              {fileError && (
                <p className="sf-askcard-error" role="alert">
                  {fileError}
                </p>
              )}
            </div>
          )}

          {(kind === "approval" || kind === "review") && noteBox}

          {error && (
            <p className="sf-askcard-error" role="alert">
              {error}
            </p>
          )}
          {busy && (
            <p className="sf-visually-hidden" role="status">
              {text("ask.sending")}
            </p>
          )}
          <div className="sf-askcard-actions">{actions}</div>
          {kind === "answer" && (
            <p className="sf-askcard-help" id={helpId}>
              {text("ask.helpAnswer")}
            </p>
          )}
          {kind === "connector" && (
            <p className="sf-askcard-help" id={helpId}>
              {text("ask.helpConnector")}
            </p>
          )}
        </>
      )}

      {long && (
        <Dialog open={reviewing && !settled} title={text("ask.fullSql")} description={question} size="lg" onClose={() => setReviewing(false)} actions={decisionButtons(true)}>
          <CodeBlock code={sql} language="sql" label={text("ask.fullSql")} />
          {noteBox}
        </Dialog>
      )}
    </section>
  );
}

export interface AskPointerProps {
  /** The question asked, as the card put it. */
  question: string;
  /** The DOM id of the card (`AskCard`'s `id`). */
  target: string;
  className?: string;
}

/**
 * A line in a thread that points back to a question still open: a jump-to link, not a button. It scrolls to the
 * card by its id and moves focus to it.
 */
export function AskPointer({ question, target, className }: AskPointerProps) {
  const go = (event: { preventDefault(): void }) => {
    event.preventDefault();
    const card = document.getElementById(target);
    if (!card) return;
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "center" });
    card.focus({ preventScroll: true });
  };
  return (
    <p className={["sf-askcard-pointer", className].filter(Boolean).join(" ")}>
      {text("ask.pointer", { question })}{" "}
      <a href={`#${target}`} onClick={go}>
        {text("ask.goTo")} <span aria-hidden="true">↑</span>
      </a>
    </p>
  );
}
