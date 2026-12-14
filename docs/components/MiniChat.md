# MiniChat

`import { MiniChat } from "@surfaces-ui/chat";`

The help chat on its own: a small non-modal dialog, placed by the button that opened it, where a person asks about one reply (or about nothing in particular) and a separate agent only explains. `Chat`, `AnalyticsChat` and `MessageList` open it from a reply's help button (`replyActions.help`); place it yourself for a help button of your own, or beside a conversation you draw with your own components. It is the chat's own parts in a smaller frame, with nothing of a full chat's setup: no files, models, sessions or approvals. Escape or Close ends it, and focus goes back where it came from.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `about` | object |  | The reply it is about, as the agent is told of it (`replyContext(thread, messageId)`). Left out: help about nothing in particular. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `help` (required): **Help agent.** `{ agent, starters, empty }`: the `AgentBackend` that answers, separate from the conversation's own. On the page, the Chat page's scripted guide, not a model.
- `catalog` (required): **Catalog.** The catalog the conversation uses. A help agent's drawn components are dropped all the same. On the page, `analyticsCatalog`.
- `renderers` (required): **Renderers.** What draws the catalog's components in its replies. On the page, `lazyAnalyticsRenderers`.
- `anchor`: **Placed by a button.** The button it was opened from: it is placed beside it, and the host puts focus back on it in `onClose`. On the page, the Ask for help button.
- `replyActions`: **Toolbar on its answers.** Thumbs and copy under the help agent's own answers (`onRate`, `copy`; other entries are ignored).
- `initialThread`: **Go on from before.** The help chat as it was left, read once: keep what `onThreadChange` gives and pass it back to reopen it.

## Callbacks

- `onClose`: Close or Escape was pressed. Required: the host stops drawing it and puts focus back.
- `onThreadChange`: The help chat whenever a turn ends and as it stands when it closes, to keep it.
- `onContinue`: "Continue in chat" was pressed, with the message to put in the main composer, unsent. Without it the button is not drawn.

## Example

```tsx
<MiniChat
  about={{"messageId":2,"question":"Which region sold the most last quarter?","text":"The West sold the most: 41,200 in revenue, 12% more than the North.","generatedBy":"scripted demo (not a model)","steps":[{"title":"Revenue by region","tool":"run_query","status":"done","detail":"SELECT region, SUM(amount) AS revenue FROM orders GROUP BY region ORDER BY revenue DESC"}],"components":[]}}
  help={help}
  catalog={catalog}
  renderers={renderers}
  anchor={anchor}
  onClose={…}
  onThreadChange={…}
  onContinue={…}
/>
```
