# AskPointer

A line in a thread that points back to an `AskCard` still waiting on the person: "Waiting on you: <question>. Go to the question". It scrolls to the card and focuses it.

## Props

- `question`: string | binding | call
- `target`: string — The id of the AskCard component it points to.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.AskPointer
  question="Which database should I load the tables into?"
  target="database"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "database-pointer",
  "component": "AskPointer",
  "question": "Which database should I load the tables into?",
  "target": "database"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "database-pointer",
  "elements": {
    "database-pointer": {
      "type": "AskPointer",
      "props": {
        "question": "Which database should I load the tables into?",
        "target": "database"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-ask-pointer
  question="Which database should I load the tables into?"
  target="database"
></sf-ask-pointer>
```
