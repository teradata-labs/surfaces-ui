# AnalyticsChat

`import { AnalyticsChat } from "@surfaces-ui/chat";`

The chat for data people: the conversation always shown, with a rail of panels beside it for only what the host gives: saved conversations (`sessions`), what the conversation has made (`artifacts`), domains, tables and files to attach (`browse`), and the agent's setup (`agents` or `providers`). Its composer attaches files, switches the model, sets up the agent's skills and connectors, and takes voice behind consent. Every component the agent draws appears in the thread, live.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `starters` | string[] |  | Offered as one-press examples before anything is said. |
| `placeholder` | string |  | The message box's placeholder. |
| `empty` | string |  | Shown before anything is said. |
| `height` | integer |  | Height of the whole chat in px. Default 640. |
| `menuLimit` | integer |  | Items a composer menu shows before "View all…". Default 5. |
| `user` | object |  | Who is using it, from the host's sign-in: recorded on approvals, events and arrangements. |
| `settings` | object |  | What the person chose: agent, model, provider, skills, connectors and source. Sent with each turn; the backend refuses what it did not offer. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `agent` (required): **Agent.** Any `AgentBackend`. On the page, the scripted demo agent answering from a written conversation.
- `sessions`: **Saved conversations.** A Conversations panel to search, filter, sort and group them; every conversation is saved as it goes. `librarySessions(library)` or `memorySessions()`.
- `artifacts`: **Artifacts.** An Artifacts panel of what the conversation made (`threadArtifacts`): each component the agent drew and each query it ran, with the question that led to it. A row opens on the thing itself and can bring its reply into view. Pass `{ actions }` for what the host offers for one, such as saving it (`artifactPage` gives the page to keep); what an action answers is said under the row. With it or `sessions`, a header (`ChatHeader`; `header={false}` leaves it out) names the conversation and reaches recent conversations, New and the artifacts.
- `browse`: **Data panel.** Domains, tables and files to attach to a message, over the source in `settings`. `browse.domains` (`DataDomain[]`) are subject areas over tables, shown first and attached whole or one table at a time; `domainsFromKeys` reads them from foreign keys.
- `agents`: **Agent setup.** What the backend offers (`DescribeAgents`): agents with their models, skills and connectors, in the Setup menu and panel.
- `providers`: **Model providers.** Where models run, each with its models: the Model menu groups them and a pick sets `provider` and `model`. A model's `level` ({ value, of, label }) is drawn as rising bars beside its word.
- `attachFiles`: **Attach files.** The + menu, drop and paste. The host decides what a file becomes: data (`ref`), a picture shown as a chip with a thumbnail (`attachment`), or something it handled itself (`taken`); the agent is told a table or a file by name, never its contents. `accept`, `uploadDetail`, `dropTarget` and `composerRef` shape the picker, its menu text and where files can be dropped from.
- `speech`: **Voice.** Dictation and a spoken conversation, asked for once with `speechConsent` (Chrome sends audio to Google).
- `replyActions`: **Reply toolbar.** A toolbar under each finished reply, one button per entry given: `onRate` (thumbs), `speech` (read aloud), `copy` and `onFeedback` (a form; the reply's words go with it only when the person ticks the box). Ratings are kept in the thread. On the page, every entry but `help`, which is its own part.
- `replyActions.help`: **Help chat.** `{ agent, agentId, starters, empty, onContinue }`: a help button in each finished reply's toolbar that opens `MiniChat`, a small chat about that reply answered by a separate `AgentBackend` that only explains (it is told the reply, an approval ends its turn and anything it draws is dropped). Help chats are kept in the thread; "Continue in chat" puts a message in the composer, unsent. On the page the help agent is a script, not a model: the Chat page's scripted guide.

## Callbacks

- `onSettingsChange`: A person changed the agent, model, skills or connectors.
- `onContext`: What a person does in a drawn component, as it happens; it also goes with the next turn.
- `onLayoutChange`: Where the panels are, as plain JSON to keep.
- `onConnect`: A connector's sign-in link, for the host to open.

## Example

```tsx
<AnalyticsChat
  starters={["Show the data model","Browse the data"]}
  menuLimit={5}
  height={640}
  agent={agent}
  sessions={sessions}
  artifacts={artifacts}
  browse={browse}
  replyActions={{ help }}
  onSettingsChange={…}
  onContext={…}
  onLayoutChange={…}
  onConnect={…}
/>
```
