# SideNav

Navigation down the side of a surface: groups of items, with the current one marked. Open, it sits beside the content. A person can collapse it to a strip of icons, which opens over the content under a pointer or the keyboard and folds again afterwards (it never covers anything outside the surface). In a narrow surface or on a narrow screen it is always the strip. Give each item an `icon`, since the strip shows only that (one without shows its first letter), and a `count` where things wait for a person. `footerItems` sit at the foot, apart from the groups: settings, help. An item with `href` is a link (http and https only; in an app, a route of the app such as `/orders` is too, and opens in place); one without sends the event with its `id`. Bind `current` to a data path to mark the item for what is showing.

## Props

- `label` (optional): string — What the navigation is for, for assistive technology.
- `groups`: array of { label?: string, items: array of object }
- `footerItems` (optional): array of { id: string, label: string, href?: string, icon?: icon name, count?: integer, 0 to 9999, countOf?: string } — Items at the foot, apart from the groups.
- `current` (optional): string | binding | call — The id of the item for what is showing.
- `pinned` (optional): boolean — Whether it starts open beside the content. Defaults to true; false starts it as the strip of icons.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When an item without a link is chosen. Adds `id` (the item's id).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.SideNav
  label="Sections"
  groups={[{ label: "Sales", items: [{ id: "overview", label: "Overview", icon: "home" }, { id: "orders", label: "Orders", icon: "table", count: 4, countOf: "orders to review" }] }]}
  footerItems={[{ id: "settings", label: "Settings", icon: "settings" }]}
  current="overview"
  action={{ event: { name: "navigate" } }}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "nav",
  "component": "SideNav",
  "label": "Sections",
  "groups": [
    {
      "label": "Sales",
      "items": [
        {
          "id": "overview",
          "label": "Overview",
          "icon": "home"
        },
        {
          "id": "orders",
          "label": "Orders",
          "icon": "table",
          "count": 4,
          "countOf": "orders to review"
        }
      ]
    }
  ],
  "footerItems": [
    {
      "id": "settings",
      "label": "Settings",
      "icon": "settings"
    }
  ],
  "current": "overview",
  "action": {
    "event": {
      "name": "navigate"
    }
  }
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "nav",
  "elements": {
    "nav": {
      "type": "SideNav",
      "props": {
        "label": "Sections",
        "groups": [
          {
            "label": "Sales",
            "items": [
              {
                "id": "overview",
                "label": "Overview",
                "icon": "home"
              },
              {
                "id": "orders",
                "label": "Orders",
                "icon": "table",
                "count": 4,
                "countOf": "orders to review"
              }
            ]
          }
        ],
        "footerItems": [
          {
            "id": "settings",
            "label": "Settings",
            "icon": "settings"
          }
        ],
        "current": "overview",
        "action": {
          "event": {
            "name": "navigate"
          }
        }
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-side-nav
  label="Sections"
  groups='[{"label":"Sales","items":[{"id":"overview","label":"Overview","icon":"home"},{"id":"orders","label":"Orders","icon":"table","count":4,"countOf":"orders to review"}]}]'
  footer-items='[{"id":"settings","label":"Settings","icon":"settings"}]'
  current="overview"
  action='{"event":{"name":"navigate"}}'
></sf-side-nav>
```
