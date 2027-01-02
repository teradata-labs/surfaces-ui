# Tabs

Switches between several children, one visible at a time: views of the same thing (a chart and its table), or sections of one page. A bar too narrow for its tabs scrolls, and seven or more become one button that opens the list, so any number fits. For the pages of an app use SideNav.

## Props

- `tabs`: array of { title: string | binding | call, child: string }
- `overflow` (optional): "auto" | "scroll" | "menu" — How the tabs are drawn: "scroll" is a bar that scrolls sideways, "menu" one button that opens the list. Leave out ("auto") to have it chosen by their number and width.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Tabs tabs={[{ title: "Chart", child: "chart" }, { title: "Table", child: "table" }]} />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "views",
  "component": "Tabs",
  "tabs": [
    {
      "title": "Chart",
      "child": "chart"
    },
    {
      "title": "Table",
      "child": "table"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "views",
  "elements": {
    "views": {
      "type": "Tabs",
      "props": {
        "tabs": [
          {
            "title": "Chart",
            "child": "chart"
          },
          {
            "title": "Table",
            "child": "table"
          }
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-tabs
  tabs='[{"title":"Chart","child":"chart"},{"title":"Table","child":"table"}]'
></sf-tabs>
```
