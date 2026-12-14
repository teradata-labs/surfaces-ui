import { type AppComponentDoc, type PropSchema, describeAppComponent } from "@surfaces-ui/components/app-components";
import type { AnalyticsChatProps } from "./AnalyticsChat.js";
import type { ChatProps } from "./Chat.js";
import type { MiniChatProps } from "./MiniChat.js";
import type { PageStudioProps } from "./PageStudio.js";

/*
 * The chat package's app components, described once as data (see
 * `describeAppComponent` in @surfaces-ui/components): the playground draws a
 * page for each, and `pnpm docs:gen` writes docs/components.
 */

const CHAT = "@surfaces-ui/chat";
const words: Record<string, PropSchema> = {
  starters: { type: "array", items: { type: "string" }, description: "Offered as one-press examples before anything is said." },
  placeholder: { type: "string", description: "The message box's placeholder." },
  empty: { type: "string", description: "Shown before anything is said." },
  height: { type: "integer", minimum: 240, description: "Height of the whole chat in px. Default 640." },
};
const settings: PropSchema = {
  type: "object",
  description: "What the person chose: agent, model, provider, skills, connectors and source. Sent with each turn; the backend refuses what it did not offer.",
  properties: {
    agentId: { type: "string" },
    model: { type: "string" },
    provider: { type: "string" },
    skillIds: { type: "array", items: { type: "string" } },
    connectorIds: { type: "array", items: { type: "string" } },
    sourceId: { type: "string" },
  },
};
const user: PropSchema = {
  type: "object",
  description: "Who is using it, from the host's sign-in: recorded on approvals, events and arrangements.",
  properties: { id: { type: "string" }, name: { type: "string" } },
};

export const analyticsChatDoc = describeAppComponent<AnalyticsChatProps>()({
  name: "AnalyticsChat",
  from: CHAT,
  description:
    "The chat for data people: the conversation always shown, with a rail of panels beside it for only what the host gives: saved conversations (`sessions`), what the conversation has made (`artifacts`), domains, tables and files to attach (`browse`), and the agent's setup (`agents` or `providers`). Its composer attaches files, switches the model, sets up the agent's skills and connectors, and takes voice behind consent. Every component the agent draws appears in the thread, live.",
  props: {
    type: "object",
    properties: { ...words, menuLimit: { type: "integer", minimum: 1, maximum: 20, description: 'Items a composer menu shows before "View all…". Default 5.' }, user, settings },
    required: [],
  },
  parts: [
    { prop: "agent", label: "Agent", description: "Any `AgentBackend`. On the page, the scripted demo agent answering from a written conversation.", required: true },
    { prop: "sessions", label: "Saved conversations", description: "A Conversations panel to search, filter, sort and group them; every conversation is saved as it goes. `librarySessions(library)` or `memorySessions()`.", on: true },
    { prop: "artifacts", label: "Artifacts", description: "An Artifacts panel of what the conversation made (`threadArtifacts`): each component the agent drew and each query it ran, with the question that led to it. A row opens on the thing itself and can bring its reply into view. Pass `{ actions }` for what the host offers for one, such as saving it (`artifactPage` gives the page to keep); what an action answers is said under the row. With it or `sessions`, a header (`ChatHeader`; `header={false}` leaves it out) names the conversation and reaches recent conversations, New and the artifacts.", on: true },
    { prop: "browse", label: "Data panel", description: "Domains, tables and files to attach to a message, over the source in `settings`. `browse.domains` (`DataDomain[]`) are subject areas over tables, shown first and attached whole or one table at a time; `domainsFromKeys` reads them from foreign keys.", on: true },
    { prop: "agents", label: "Agent setup", description: "What the backend offers (`DescribeAgents`): agents with their models, skills and connectors, in the Setup menu and panel." },
    { prop: "providers", label: "Model providers", description: "Where models run, each with its models: the Model menu groups them and a pick sets `provider` and `model`. A model's `level` ({ value, of, label }) is drawn as rising bars beside its word." },
    { prop: "attachFiles", label: "Attach files", description: "The + menu, drop and paste. The host decides what a file becomes: data (`ref`), a picture shown as a chip with a thumbnail (`attachment`), or something it handled itself (`taken`); the agent is told a table or a file by name, never its contents. `accept`, `uploadDetail`, `dropTarget` and `composerRef` shape the picker, its menu text and where files can be dropped from." },
    { prop: "speech", label: "Voice", description: "Dictation and a spoken conversation, asked for once with `speechConsent` (Chrome sends audio to Google)." },
    { prop: "replyActions", label: "Reply toolbar", description: "A toolbar under each finished reply, one button per entry given: `onRate` (thumbs), `speech` (read aloud), `copy` and `onFeedback` (a form; the reply's words go with it only when the person ticks the box). Ratings are kept in the thread. On the page, every entry but `help`, which is its own part." },
    { prop: "replyActions.help", label: "Help chat", on: true, description: "`{ agent, agentId, starters, empty, onContinue }`: a help button in each finished reply's toolbar that opens `MiniChat`, a small chat about that reply answered by a separate `AgentBackend` that only explains (it is told the reply, an approval ends its turn and anything it draws is dropped). Help chats are kept in the thread; \"Continue in chat\" puts a message in the composer, unsent. On the page the help agent is a script, not a model: the Chat page's scripted guide." },
  ],
  callbacks: [
    { prop: "onSettingsChange", description: "A person changed the agent, model, skills or connectors." },
    { prop: "onContext", description: "What a person does in a drawn component, as it happens; it also goes with the next turn." },
    { prop: "onLayoutChange", description: "Where the panels are, as plain JSON to keep." },
    { prop: "onConnect", description: "A connector's sign-in link, for the host to open." },
  ],
  example: { starters: ["Show the data model", "Browse the data"], menuLimit: 5, height: 640 },
});

export const chatDoc = describeAppComponent<ChatProps>()({
  name: "Chat",
  from: CHAT,
  description:
    "A conversation with any agent, on its own: replies hold Markdown, tool steps, approvals and any catalog component drawn inline. Use it inside your own layout; use `AnalyticsChat` for the whole workspace. A thread is a document: open on one with `initialThread` and save every change from `onThreadChange`.",
  props: {
    type: "object",
    properties: { ...words, agentId: { type: "string", description: "The agent to talk to when the backend has several." }, contextPackId: { type: "string", description: "Limit the agent to the data in this saved context pack." }, storageKey: { type: "string" }, user, settings },
  },
  parts: [
    { prop: "agent", label: "Agent", description: "Any `AgentBackend`. On the page, the scripted demo agent.", required: true },
    { prop: "storage", label: "Keep across reloads", description: "Where to keep the thread (`browserStorage()` from `@surfaces-ui/state`, or your own); checked when it loads." },
    { prop: "agents", label: "Agent menus", description: "What the backend offers, for the composer's Setup menu. Needs `onSettingsChange`." },
    { prop: "providers", label: "Model providers", description: "Where models run: the Model menu groups them by provider." },
    { prop: "replyActions", label: "Reply toolbar", description: "A toolbar under each finished reply, one button per entry given: `onRate` (thumbs), `speech` (read aloud), `copy` and `onFeedback` (a form; the reply's words go with it only when the person ticks the box). Ratings are kept in the thread. On the page, every entry but `help`, which is its own part." },
    { prop: "replyActions.help", label: "Help chat", on: true, description: "`{ agent, agentId, starters, empty, onContinue }`: a help button in each finished reply's toolbar that opens `MiniChat`, a small chat about that reply answered by a separate `AgentBackend` that only explains (it is told the reply, an approval ends its turn and anything it draws is dropped). Help chats are kept in the thread; \"Continue in chat\" puts a message in the composer, unsent. On the page the help agent is a script, not a model: the Chat page's scripted guide." },
  ],
  callbacks: [
    { prop: "onThreadChange", description: "The thread after every change, to save it or build from what was drawn." },
    { prop: "onSettingsChange", description: "A person changed the agent, model, skills or connectors." },
    { prop: "onContext", description: "What a person does in a drawn component." },
    { prop: "onReferencesChange", description: "Tables and columns attached to the message being written, when the host holds them." },
  ],
  example: { starters: ["Show the data model"], height: 560 },
});

export const pageStudioDoc = describeAppComponent<PageStudioProps>()({
  name: "PageStudio",
  from: CHAT,
  description:
    "A page beside an instruction box: a person says what to change, an agent answers with A2UI, and its reply becomes page edits checked against the catalog. Each instruction is one undo step and the log says who made each change. With `arrange`, a person can also lay the page out by hand (drag, side by side, heights and widths, all by keyboard too): each arrangement is one undo step, logged by them, and told to the agent with the next instruction.",
  props: {
    type: "object",
    properties: { starters: words.starters, arrange: { type: "boolean", description: "Offer Arrange beside Undo and Redo." }, user, settings },
  },
  parts: [
    { prop: "agent", label: "Agent", description: "Any `AgentBackend`. On the page, the scripted demo agent that edits dashboards.", required: true },
    { prop: "page", label: "Page", description: "The `PageDocument` to start from: a dashboard from the gallery.", required: true },
    { prop: "providers", label: "Model providers", description: "Where models run: the Model menu groups them by provider." },
  ],
  callbacks: [
    { prop: "onChange", description: "The page after each change, to save it." },
    { prop: "onSettingsChange", description: "A person changed the model." },
  ],
  example: { arrange: true, user: { id: "you", name: "you" } },
});

export const miniChatDoc = describeAppComponent<MiniChatProps>()({
  name: "MiniChat",
  from: CHAT,
  description:
    "The help chat on its own: a small non-modal dialog, placed by the button that opened it, where a person asks about one reply (or about nothing in particular) and a separate agent only explains. `Chat`, `AnalyticsChat` and `MessageList` open it from a reply's help button (`replyActions.help`); place it yourself for a help button of your own, or beside a conversation you draw with your own components. It is the chat's own parts in a smaller frame, with nothing of a full chat's setup: no files, models, sessions or approvals. Escape or Close ends it, and focus goes back where it came from.",
  props: {
    type: "object",
    properties: {
      about: {
        type: "object",
        description: "The reply it is about, as the agent is told of it (`replyContext(thread, messageId)`). Left out: help about nothing in particular.",
        properties: {
          messageId: { type: "integer" },
          question: { type: "string", description: "What the person asked." },
          text: { type: "string", description: "The reply's words." },
          generatedBy: { type: "string", description: "Who answered." },
          steps: { type: "array", description: "The steps it took: `{ title, tool, status, detail }`.", items: { type: "object" } },
          components: { type: "array", description: "The components it drew, as the agent wrote them (definitions only, never rows).", items: { type: "object" } },
        },
      },
    },
  },
  parts: [
    { prop: "help", label: "Help agent", description: "`{ agent, starters, empty }`: the `AgentBackend` that answers, separate from the conversation's own. On the page, the Chat page's scripted guide, not a model.", required: true },
    { prop: "catalog", label: "Catalog", description: "The catalog the conversation uses. A help agent's drawn components are dropped all the same. On the page, `analyticsCatalog`.", required: true },
    { prop: "renderers", label: "Renderers", description: "What draws the catalog's components in its replies. On the page, `lazyAnalyticsRenderers`.", required: true },
    { prop: "anchor", label: "Placed by a button", description: "The button it was opened from: it is placed beside it, and the host puts focus back on it in `onClose`. On the page, the Ask for help button.", on: true },
    { prop: "replyActions", label: "Toolbar on its answers", description: "Thumbs and copy under the help agent's own answers (`onRate`, `copy`; other entries are ignored)." },
    { prop: "initialThread", label: "Go on from before", description: "The help chat as it was left, read once: keep what `onThreadChange` gives and pass it back to reopen it." },
  ],
  callbacks: [
    { prop: "onClose", description: "Close or Escape was pressed. Required: the host stops drawing it and puts focus back." },
    { prop: "onThreadChange", description: "The help chat whenever a turn ends and as it stands when it closes, to keep it." },
    { prop: "onContinue", description: "\"Continue in chat\" was pressed, with the message to put in the main composer, unsent. Without it the button is not drawn." },
  ],
  example: { about: { messageId: 2, question: "Which region sold the most last quarter?", text: "The West sold the most: 41,200 in revenue, 12% more than the North.", generatedBy: "scripted demo (not a model)", steps: [{ title: "Revenue by region", tool: "run_query", status: "done", detail: "SELECT region, SUM(amount) AS revenue FROM orders GROUP BY region ORDER BY revenue DESC" }], components: [] } },
});

/** Every app component of `@surfaces-ui/chat`. */
export const chatAppComponents: AppComponentDoc[] = [analyticsChatDoc, chatDoc, miniChatDoc, pageStudioDoc];
