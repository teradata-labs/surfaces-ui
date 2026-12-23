# Steps

Numbered steps in order, a title and a sentence each, side by side when wide. Two to six. For what a reader does, not progress (StepFlow).

## Props

- `label` (optional): string
- `items`: array of { title: string, text?: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Steps
  label="How it works"
  items={[{ title: "Add your work", text: "Paste a list." }, { title: "Set the order", text: "Drag tasks into place." }, { title: "Share the plan", text: "Send a link." }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "how",
  "component": "Steps",
  "label": "How it works",
  "items": [
    {
      "title": "Add your work",
      "text": "Paste a list."
    },
    {
      "title": "Set the order",
      "text": "Drag tasks into place."
    },
    {
      "title": "Share the plan",
      "text": "Send a link."
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "how",
  "elements": {
    "how": {
      "type": "Steps",
      "props": {
        "label": "How it works",
        "items": [
          {
            "title": "Add your work",
            "text": "Paste a list."
          },
          {
            "title": "Set the order",
            "text": "Drag tasks into place."
          },
          {
            "title": "Share the plan",
            "text": "Send a link."
          }
        ]
      }
    }
  }
}
```
