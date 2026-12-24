# Plans

Plans or options to compare: one to four equal cards, 3 across by the room, each a name, a `badge` ribbon, a line, `figures` (a large value under its label), `rows` and a button. `highlight` rings one card and needs a `badge`. An item with `href` is a link; one without sends `select` with its `id`.

## Props

- `label` (optional): string
- `level` (optional): 1 | 2 | 3 | 4 — The level of each name. Defaults to 3.
- `items`: array of { id: string, name: string, badge?: string, highlight?: boolean, summary?: string, figures?: array of object, rows?: array of object, cta?: string, href?: string }
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a plan's button without a link is chosen. Adds `id` (the item's id).

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Plans
  label="Plans"
  items={[{ id: "solo", name: "Solo", figures: [{ label: "Monthly price", value: "$0" }], rows: [{ label: "Projects", value: "3" }], cta: "Start free", href: "/start" }, { id: "team", name: "Team", badge: "Recommended", highlight: true, figures: [{ label: "Monthly price", value: "$12" }], rows: [{ label: "Projects", value: "Unlimited" }], cta: "Choose", href: "/team" }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "plans",
  "component": "Plans",
  "label": "Plans",
  "items": [
    {
      "id": "solo",
      "name": "Solo",
      "figures": [
        {
          "label": "Monthly price",
          "value": "$0"
        }
      ],
      "rows": [
        {
          "label": "Projects",
          "value": "3"
        }
      ],
      "cta": "Start free",
      "href": "/start"
    },
    {
      "id": "team",
      "name": "Team",
      "badge": "Recommended",
      "highlight": true,
      "figures": [
        {
          "label": "Monthly price",
          "value": "$12"
        }
      ],
      "rows": [
        {
          "label": "Projects",
          "value": "Unlimited"
        }
      ],
      "cta": "Choose",
      "href": "/team"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "plans",
  "elements": {
    "plans": {
      "type": "Plans",
      "props": {
        "label": "Plans",
        "items": [
          {
            "id": "solo",
            "name": "Solo",
            "figures": [
              {
                "label": "Monthly price",
                "value": "$0"
              }
            ],
            "rows": [
              {
                "label": "Projects",
                "value": "3"
              }
            ],
            "cta": "Start free",
            "href": "/start"
          },
          {
            "id": "team",
            "name": "Team",
            "badge": "Recommended",
            "highlight": true,
            "figures": [
              {
                "label": "Monthly price",
                "value": "$12"
              }
            ],
            "rows": [
              {
                "label": "Projects",
                "value": "Unlimited"
              }
            ],
            "cta": "Choose",
            "href": "/team"
          }
        ]
      }
    }
  }
}
```
