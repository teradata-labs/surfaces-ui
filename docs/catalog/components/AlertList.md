# AlertList

The alerts on a source, read from the alerts backend: what number each watches and when it fires, how it stands now and since when, how its last checks went, and who is told. Firing alerts come first. A person can check one now, mute it, ask to be told and delete it after confirming. Give `subscriber` (who the person is, as the backend knows them) to offer "Tell me". Give `action` to be told when they ask to edit one or to write a new one (`alert`, `name`); answer with an AlertEditor.

## Props

- `sourceId` (optional): string | binding | call — Only alerts that read this source.
- `subscriber` (optional): string — Who the person is, as the backend knows them.
- `history` (optional): integer, 1 to 60 — Past checks marked beside each alert. Defaults to 12.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **edit**: When a person asks to change an alert, or to write a new one. Adds `alert` (the alert's id, or empty for a new one), `name` (the alert's name, or empty).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.AlertList sourceId="lake" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "alerts",
  "component": "AlertList",
  "sourceId": "lake"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "alerts",
  "elements": {
    "alerts": {
      "type": "AlertList",
      "props": {
        "sourceId": "lake"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-alert-list source-id="lake"></sf-alert-list>
```
