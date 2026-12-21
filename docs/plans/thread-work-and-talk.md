# Work in the thread, and conversations by voice

A plan to consider, not yet approved. It covers two things that share one contract:

1. **Work in the thread.** How an agent's tasks, tool calls, their results, plans, sub-agents and background work are shown in a conversation. Today a reply shows a flat list of steps.
2. **Conversation streams.** Talking with an agent hands-free (more than dictation), and following a conversation from anywhere: after a disconnect, from another device, or while it works in the background.

The hypothesis tree concept led here. A hypothesis tree is a tree of tasks, each with a request, a result and a verdict. If the thread gets a proper model of work, the tree becomes one more view of it, not a separate thing.

Mock-up: the "Work in the thread" page in the Surfaces UI R&D concept series (an artifact on claude.ai, private to its owner until shared). It plays a sample turn and shows the same events as the thread, the task list and the tree, with the talk bar.

The reference design for voice and following a turn is loom-mobile's Talk mode and turn following. By rule 8 nothing is copied from it: what follows describes behaviour, and the code here is written fresh.

## What is there now

| Piece | Where | What it does | What it lacks |
|---|---|---|---|
| `Step` | `proto/surfaces/v1/agent.proto` | `id`, `title`, `status` (running, done, failed), `tool`, one `detail` string, `duration_ms`. Events with the same id update it | A parent, structured arguments, a result, progress, who did it, a plan, cancel, retry, a "preparing" state, work that outlives the turn |
| `ToolSteps` | `packages/chat/src/Chat.tsx` | A list per reply; each step opens to show its tool and detail, highlighted as code | Grouping, collapse once done, a running timer, the words the agent said before a tool, results drawn as results |
| `StepFlow`, `AskCard` | `packages/components/src/review` | Where multi-step work stands; a question a run asks a person | Not fed by agent events in the thread |
| `ApprovalCard` | `packages/chat` | Digest, edits, expiry, reasons, several deciders | Nothing to change here; voice must respect it |
| `useVoice` | `packages/chat/src/voice.ts` | Dictation, and a conversation loop: listen, send after 1.2 s of quiet, read the finished reply, listen again; stops on an approval, Escape, or 30 s of silence | Reading while the reply streams, interrupting by talking, talking while it thinks, end phrases, a spoken version of the reply, voice answers to safe questions, more than one conversation |
| `SpeechAdapter` | `packages/chat/src/speech.ts` | `listen`, `speak`, `cancelSpeech`, a `label` saying where audio goes; `browserSpeech()` | Echo guard, audio route changes, a duplex or realtime adapter |
| Turn stream | `AgentBackend.send` | One turn's events while the client holds the connection | Nothing to resume after a disconnect, nothing to follow a conversation that is running elsewhere |

## What loom-mobile shows works

Behaviour worth matching, from its Talk mode and thread:

- **No realtime voice model by default.** Speech is turned into text on the device, the turn is an ordinary text turn, and the reply is read aloud a sentence at a time. Tools and approvals keep working, the cost is the text model's, and audio stays local. A live voice model is an opt-in extra with its price shown.
- **Talk is a mode of the composer.** A bar replaces the message box, with four states (off, listening, thinking, speaking), a hint for each ("You can keep talking", "Talk or tap to interrupt") and the partial words as they are heard.
- **Turn-taking a person doesn't have to learn.** About 1.2 s of quiet sends. Talking while it reads stops the reading (barge-in). Talking while it thinks is queued and sent next. "That's all" ends it; so do two minutes of quiet; a long session asks "Still there?".
- **A spoken reply is not the written one.** Sentences are read as they complete, Markdown is removed, and code or a table becomes "I put it on your screen".
- **Voice can answer only what is safe.** A spoken yes counts for low-risk, undoable actions. Anything else says "I need your OK on the screen" and shows the approval.
- **Several conversations by voice.** "Start a new one to…", "go to the Denver one", "what else is going on?". Background conversations report checking, working, question or ready, and news is announced in the next pause.
- **Steps in plain words.** "Searching your email…" while running, "Searched your email" when done. The words the agent said before a tool sit with that tool. When done, the list collapses to "5 steps"; what the reply made stays visible.
- **A plan card beside the reply.** "2 of 5 done", with done, in progress, blocked and cancelled, and "Keep going" when a reply stopped early.
- **Following a turn after a disconnect.** If the message arrived, the client follows the running turn and shows its steps until it ends. If it did not, the person is told to send it again.

Where we differ: loom-mobile hides arguments and results because its readers are not technical. Ours often are. Plain words come first, and the arguments, the SQL and the result are one press away, as `ToolSteps` already does.

## Design: one model of work

### The contract

Additive changes to `agent.proto` (rule 1: nothing removed or renumbered).

```proto
// Step grows from "a tool call" to "a piece of work".
message Step {
  string id = 1;
  string title = 2;
  StepStatus status = 3;
  string tool = 4;
  string detail = 5;
  uint64 duration_ms = 6;
  // New:
  string parent_id = 7;                    // nesting: a sub-agent's steps, a task's tool calls
  StepKind kind = 8;
  string agent = 9;                        // who did it, when there are several: "skeptic"
  google.protobuf.Struct input = 10;       // the arguments, as structured data
  StepResult result = 11;
  Progress progress = 12;
  string said_before = 13;                 // what the agent said just before this, moved here from the reply
  string started_at = 14;                  // ISO 8601
  bool cancellable = 15;
  bool background = 16;                    // keeps running after the turn ends
  string plan_item_id = 17;                // the plan item this work serves
  Verdict verdict = 18;                    // for a test or a check: what the result means
}

enum StepKind {
  STEP_KIND_UNSPECIFIED = 0;  // a tool call, as today
  STEP_KIND_TOOL = 1;
  STEP_KIND_TASK = 2;         // a unit of work with steps under it
  STEP_KIND_AGENT = 3;        // a sub-agent's turn
  STEP_KIND_CHECK = 4;        // a skeptic check: passes or fails
  STEP_KIND_TEST = 5;         // a hypothesis: confirmed, partial or ruled out
}

// New values on StepStatus: PREPARING (the model is still writing the call),
// WAITING (on a person or another step), CANCELLED, BLOCKED.

message StepResult {
  string summary = 1;                      // "41 rows", "Drew a bar chart"
  uint64 row_count = 2;
  string surface_id = 3;                   // a surface this step drew
  string query_trace_id = 4;               // the run in @surfaces-ui/trace
  AgentError error = 5;
  bool retryable = 6;
}

message Progress { double fraction = 1; string note = 2; }  // fraction < 0: unknown

message Verdict {
  string outcome = 1;                      // "confirmed" | "partial" | "ruled_out" | "passed" | "failed"
  string reason = 2;
  double share = 3;                        // for a test: its share of the change, on this path
}

// A plan the agent keeps for the turn or the conversation. Sent whole each time it changes.
message Plan {
  string id = 1;
  string title = 2;
  repeated PlanItem items = 3;
}
message PlanItem {
  string id = 1;
  string title = 2;
  PlanItemStatus status = 3;               // PENDING, IN_PROGRESS, DONE, BLOCKED, CANCELLED
  string note = 4;
}

// On SendResponse's oneof: Plan plan = 10; ConversationStatus status = 11;
// On SendRequest: bool talking = 14 (answer in short spoken sentences);
//                 a new input, StepControl control = 15 (cancel or retry a step).
message StepControl { string step_id = 1; string action = 2; }  // "cancel" | "retry"
```

A client that knows none of this sees the same flat steps it sees today. A backend that sends none of it draws the same as today.

### Following a conversation

A new call on `AgentService`, an interface like every other (rule 13): a team that keeps conversations on its own backend implements it there.

```proto
rpc Watch(WatchRequest) returns (stream WatchEvent);
rpc Status(StatusRequest) returns (ConversationStatus);   // for clients that cannot hold a stream
rpc Stop(StopRequest) returns (StopResponse);

message WatchRequest { string session_id = 1; uint64 after_seq = 2; }
message WatchEvent { uint64 seq = 1; SendResponse event = 2; }
message ConversationStatus {
  string session_id = 1;
  string state = 2;            // "idle" | "working" | "waiting" | "ready"
  string title = 3;
  uint64 last_seq = 4;
  repeated Step running = 5;   // what is in progress now
  Plan plan = 6;
}
```

Every event of a turn gets a sequence number, so a client that dropped the stream asks for what came after its last one. `Status` answers "did my message arrive, and is it still working?" with one call. The same events serve a second device, a background conversation and a person who joins late.

### How it is drawn

All of this is `packages/chat`, built from parts that exist:

- **Steps, grouped.** While running: "Working · 0:42" with the current step in plain words. Consecutive steps of one kind collapse into one line ("Ran 4 queries · 2.1 s"). Each opens to its input, its result (a row count, a small `DataGrid` of the first rows, a link to the surface it drew) and its error with Retry when `retryable`. A `TASK` or `AGENT` step nests its children, and says who did it. Once the reply is done, the list collapses to "7 steps"; what the reply made stays visible.
- **Plan card.** `StepFlow` fed by `Plan` events: "3 of 5 done", each item linked to the steps that served it, with cancel and "Keep going" when a reply stopped before the plan finished.
- **Tasks panel.** A rail panel in `AnalyticsChat` listing every running and background step across this conversation and, through `Watch` and `Status`, other conversations. Each has its progress, Stop and Open.
- **Tree view.** The same steps drawn as a tree when they are `TEST` and `CHECK` kinds: this is the `HypothesisTree` component from the concept, reading thread steps instead of a document of its own. A tree saved for later is the conversation's steps, so there is one source of truth.
- **Questions stay in place.** `AskCard` and `ApprovalCard` are drawn where the work paused, and the Tasks panel shows "Waiting for you" on that conversation.

Plain words come from the backend's `title`. A client may map known tool names to verbs ("Querying orders…", "Queried orders"), but never invents what a step did.

## Design: conversations by voice

### Talk, built on what is there

`useVoice` becomes `useTalk` (keeping `useVoice` as it is for dictation), with:

- **Read while streaming**: each sentence is read as it completes, through `spokenText`, a pure function next to `speakableText`. It removes Markdown, says "I put the table on your screen" for a table, code block or surface, and skips raw data.
- **Barge-in**: talking, or pressing the bar, while it reads stops the reading and listens. Needs the adapter's echo guard (below).
- **Talk while it thinks**: words heard during a turn are queued and sent when it ends.
- **End phrases and timeouts**: "that's all", "stop", "goodbye", two minutes of quiet; "Still there?" after a long session. The phrases are a list the host can change and translate.
- **`talking: true` on the turn**, so the backend's prompt asks for short spoken answers. The written reply is still kept in full in the thread.
- **Voice answers to questions**: a choice (`AskCard` with options) can be answered by saying the option. An approval can be answered by voice only when its `risk` is `low` and it is undoable and the host allows it (`voiceApprovals: "low-risk" | "never"`, default `never`). Anything else says "I need your OK on the screen", shows the card and stops listening, as today.
- **Several conversations**: "start a new one to…", "go to the …", "what else is going on?", using `Status` across the person's conversations, and news ("the returns check is ready") announced in the next pause.

**Talk lives inside the composer, not in a bar that replaces it** (decided after the first mock). Talk turns the message box itself live: an accent edge, the words as heard fill the box, and the toolbar's Dictate and Talk buttons give way to a chip saying Listening, Thinking or Speaking, Interrupt while it speaks, and End. Typing still works throughout (the placeholder says "Speak, or type"). The chip is a live region (rule 10); its mark stops moving under `prefers-reduced-motion`. Built as a prototype: `ChatComposer` and `useVoice.interrupt`.

### Adapters

`SpeechAdapter` grows, additively:

```ts
interface SpeechAdapter {
  // as today: supported, label, listen, speak, cancelSpeech
  /** Words heard while it was speaking are dropped when they match what it said. */
  echoGuard?: boolean;
  /** Called when audio is interrupted (headphones out, a call): Talk stops and says why. */
  onInterrupted?(handler: (reason: string) => void): () => void;
  /** Streams speech as it is written, sentence by sentence; resolves when all is read. */
  speakStream?(sentences: AsyncIterable<string>): Promise<void>;
}
```

- `browserSpeech()` stays the default. Its label already says where audio goes.
- A **realtime adapter** (OpenAI Realtime, Gemini Live, a local model) is a separate, opt-in `TalkAdapter` that takes the turn's text and speaks; tools and approvals still go through the `AgentBackend`, never through the voice model. Its label says where audio goes and what it costs. Not in the first sessions.
- A **native app** passes its own adapter (as loom-mobile does with on-device recognition and echo cancellation); nothing here assumes a browser.

## Sessions

Each session is one branch and one pull request, and hands back the evidence [sessions.md](sessions.md) asks for (Chromium at desktop and phone, axe, keyboard, counts).

| Session | What | Depends on |
|---|---|---|
| T1 | The contract: `Step` fields, `StepKind`, new `StepStatus` values, `StepResult`, `Progress`, `Verdict`, `Plan`, `StepControl`, `talking`; event helpers in `@surfaces-ui/agent`; `reduceThread` keeps the new fields; `toolCallingAgent` fills `input`, `result`, `said_before` and `preparing`; conformance tests | — |
| T2 | Drawn: grouped and nested steps, running timer, results as results, Retry and Cancel, collapse when done; the plan card from `StepFlow` | T1 |
| T3 | `Watch`, `Status` and `Stop` on `AgentService`; sequence numbers; resume after a dropped stream in `useChat`; the Tasks panel in `AnalyticsChat`; the Loom adapter maps Loom's conversation status and task boards onto them | T1 |
| T4 | `useTalk`: read while streaming, `spokenText`, barge-in, queue while thinking, end phrases, `talking`; the talk bar | — (T1 for `talking`) |
| T5 | Voice answers for choices and low-risk approvals; several conversations by voice | T3, T4 |
| T6 | The tree view: `HypothesisTree` reading `TEST` and `CHECK` steps | T1, T2, and the hypothesis tree concept's verdict functions |
| T7 | Realtime `TalkAdapter`, opt-in, priced | T4; only if users ask for it in T4's sessions |

T1 and T4 can start in parallel.

**Started (prototype, not yet a session's evidence).** T1's contract is in `agent.proto` (`Step` fields 7–17, `StepKind`, `PlanItemStatus`, `StepAction`, `Plan`, `StepControl`, `SendRequest.talking`), with `agentEvent.plan` and `reduceThread` keeping the new fields; `toolCallingAgent` does not fill them yet. T2's drawing is in `Work.tsx` (`ToolSteps`, `PlanCard`) with `useChat.control` for Retry. A parent's steps start folded under a line that follows the latest change beneath it, and open on a press, when a step under them fails or waits on the person, or when the agent marks one `reveal` (`Step.reveal = 18`); Cancel is in the contract but not drawn. Talk inside the composer (part of T4) is in `ChatComposer`. The playground's Build area has a page, Work in the thread (`/work/`), with a scripted agent and a scripted voice that show all of it on `AnalyticsChat`. Retry is built through to the agents: a rerun takes the failed row as "Attempt n" (`Step.attempt`, `retry_of`, or the same tool with the same input), and a conclusion it changes is rewritten in place (`TextEdit`, "Updated" under the answer). `toolCallingAgent` reruns the call itself, marks failures that may pass `retryable` (`transientError`) and gives the model `revise_answer`; the Loom adapter sends Retry as words and maps a `revise_answer` call to an edit. Not yet run on a real model: the eval that will is [docs/evals/retry.md](../evals/retry.md). Still to do in those sessions: axe and keyboard runs in `apps/e2e`, `toolCallingAgent` filling the other fields, Cancel, and the rest of T4 (read while streaming, queue while thinking, end phrases).

## Open questions

- **How much to show by default.** Plain words with the details one press away, or the SQL visible for people who said they want it? A setting per person, or per agent?
- **Who writes the plain words.** The backend's `title`, a client map of tool names, or both? The client map is easy to get wrong for tools it does not know.
- **Plans across turns.** Is a plan per turn or per conversation? loom-mobile's task boards outlive a turn.
- **Background work and approvals.** A background step that needs approval while the person is away: does it wait, expire, or notify? Notifications are the host's (rule 13), but the contract must say what "waiting" means.
- **Echo guard in a browser.** `getUserMedia` echo cancellation plus matching heard words against what was spoken: is that enough for barge-in on a laptop speaker, or is barge-in headphones-only in the browser?
- **Voice and the data rules.** A spoken reply must never read values the written one withholds. `spokenText` works from the same reply, so it can't add any, but a realtime adapter would hear the turn's text: same rule, stated in its label.
