# Notice

`import { Notice } from "@surfaces-ui/components";`

A message in the page where it applies: something went wrong, something needs doing, something worked. It says what happened in words and offers the way to put it right; the tone adds a colour and a mark of its own shape. A warning or danger notice is announced at once when it appears (`alert`), the others when there is a pause (`status`); `announce="none"` for one that is part of the page from the start. For a passing word that something just worked use a toast (`useToast`); for a whole page that failed, `ErrorPage`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `tone` | "info" \| "success" \| "warning" \| "danger" |  | Defaults to info. |
| `title` | string |  | The notice in a few words: "Your computer is asleep". |
| `announce` | "status" \| "alert" \| "none" |  | How it is announced when it appears. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children`: **What happened.** What happened and what to do, in a sentence or two.
- `actions`: **Actions.** Buttons or links that put it right.

## Callbacks

- `onDismiss`: The close button was pressed. Leave out for a notice that stays until its cause is gone.

## Example

```tsx
<Notice
  tone="warning"
  title="Your computer is asleep"
  children={children}
  actions={actions}
  onDismiss={…}
/>
```
