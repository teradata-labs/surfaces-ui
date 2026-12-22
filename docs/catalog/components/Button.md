# Button

A control that sends an event back to the agent, or runs a function that acts. Its label is a child Text. A function call takes the event's place, or goes with it (give `event` and `functionCall` together: the event is sent first, then the call runs): `"action": {"functionCall": {"@call": "openUrl", "args": {"url": "https://example.com/start"}}}` opens a link, `setValue` (`"args": {"path": "/step", "value": 2}`) changes the surface's data with no agent, so a Next button can show a form's next step, and `navigate` (`"args": {"to": "/orders"}`) asks the host for another route.

## Props

- `child`: string — ID of a child component.
- `variant` (optional): "default" | "primary" | "borderless"
- `action`: { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `requires` (optional): array of string — Ids of inputs (TextField, NumberField, ChoicePicker, CheckBox, DateTimeInput), or of a component that holds a choice (RowList or DataGrid with `select`, FilterSelect with `value`, Chips with `selected`), this button waits for. While any of them is missing or wrong, or has no choice, the button is marked unavailable; a press then sends nothing, has each say what is wrong beside it and moves to the first. A component that is not shown (`visibleWhen`) is not waited for.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **press**: When pressed. Carries only the context declared in the action.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Button
  variant="primary"
  action={{ event: { name: "refresh", context: { region: { "@path": "/region" } } } }}
>
  {/* refresh-label is not in the surface */}
</Ui.Button>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "refresh",
  "component": "Button",
  "child": "refresh-label",
  "variant": "primary",
  "action": {
    "event": {
      "name": "refresh",
      "context": {
        "region": {
          "@path": "/region"
        }
      }
    }
  }
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "refresh",
  "elements": {
    "refresh": {
      "type": "Button",
      "props": {
        "variant": "primary",
        "action": {
          "event": {
            "name": "refresh",
            "context": {
              "region": {
                "$state": "/region"
              }
            }
          }
        }
      },
      "children": [
        "refresh-label"
      ]
    }
  }
}
```
