# Faq

Questions with their answers, each question opening its answer, the first open, in a reading measure centred under a centred Section. Two to twelve; plain text answers.

## Props

- `label` (optional): string
- `items`: array of { question: string, answer: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Faq
  label="Questions"
  items={[{ question: "Can I share a plan?", answer: "Yes. Send the link; anyone with it can read the plan." }, { question: "Is there a free plan?", answer: "Yes, for up to three projects." }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "faq",
  "component": "Faq",
  "label": "Questions",
  "items": [
    {
      "question": "Can I share a plan?",
      "answer": "Yes. Send the link; anyone with it can read the plan."
    },
    {
      "question": "Is there a free plan?",
      "answer": "Yes, for up to three projects."
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "faq",
  "elements": {
    "faq": {
      "type": "Faq",
      "props": {
        "label": "Questions",
        "items": [
          {
            "question": "Can I share a plan?",
            "answer": "Yes. Send the link; anyone with it can read the plan."
          },
          {
            "question": "Is there a free plan?",
            "answer": "Yes, for up to three projects."
          }
        ]
      }
    }
  }
}
```
