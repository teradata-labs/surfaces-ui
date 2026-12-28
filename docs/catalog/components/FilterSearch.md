# FilterSearch

A labelled search box for one text column, such as "Search by name". What is typed becomes a `contains` filter (case does not matter) for `column` in `filters`, a path in the surface's data model, keeping other filters there; views given the same `filters` path follow it, and their `sql` must have that column. To search several columns, have the query make one (`first_name || ' ' || last_name AS name`) and name that. Use it whenever people search a list or table by text; FilterBar is for a choice of values or any filter on any column.

## Props

- `label`: string | binding | call — What is searched: "Search by name".
- `column`: string — The text column searched.
- `filters`: binding — The shared filter list, e.g. { "@path": "/filters" }.
- `placeholder` (optional): string — A hint in the empty box: "Name contains…".
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **change**: When the search text changes or is cleared. Adds `filters` (the whole filter list, as the `filters` prop takes it).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.FilterSearch
  label="Search by name"
  column="customer"
  filters={{ "@path": "/filters" }}
  placeholder="Name contains…"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "search",
  "component": "FilterSearch",
  "label": "Search by name",
  "column": "customer",
  "filters": {
    "@path": "/filters"
  },
  "placeholder": "Name contains…"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "search",
  "elements": {
    "search": {
      "type": "FilterSearch",
      "props": {
        "label": "Search by name",
        "column": "customer",
        "filters": {
          "$state": "/filters"
        },
        "placeholder": "Name contains…"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-filter-search
  label="Search by name"
  column="customer"
  filters='{"@path":"/filters"}'
  placeholder="Name contains…"
></sf-filter-search>
```
