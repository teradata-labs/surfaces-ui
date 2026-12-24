# Message

One turn of a conversation, for a page that is laid out as a chat: who spoke, what they said (Markdown), and when. Put the turns in a Column, oldest first. `side: "end"` (or `you`, the person's own name, matched against each speaker) sets the person's own turns apart from everyone else's; either may come from data, so a conversation held in a table sets it for each row. The speaker is always written, so the side is never the only sign. Offer replies with Chips after the last turn, and take a typed one with a TextField and a Button. It shows a conversation; it does not run one.

## Props

- `speaker`: string | binding | call — Who spoke: a name or a role.
- `text`: string | binding | call — What they said, as Markdown.
- `side` (optional): string | binding | call — "end" for the person's own turns, "start" for the rest (the default; anything else is read as "start"). A path holding either, such as a column of the row a template draws, sets it for each turn from data.
- `you` (optional): string | binding | call — Who the person is, as the speaker is written ("You"): a turn by them is on the "end" side without a `side`. Set it once on a template and each turn's speaker decides.
- `time` (optional): string | binding | call — When, as it should read: "10:42" or "Yesterday".
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Message speaker="Assistant" text="Which table holds the articles?" time="10:42" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "turn-1",
  "component": "Message",
  "speaker": "Assistant",
  "text": "Which table holds the articles?",
  "time": "10:42"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "turn-1",
  "elements": {
    "turn-1": {
      "type": "Message",
      "props": {
        "speaker": "Assistant",
        "text": "Which table holds the articles?",
        "time": "10:42"
      }
    }
  }
}
```
