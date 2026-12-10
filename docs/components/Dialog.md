# Dialog

`import { Dialog } from "@surfaces-ui/components";`

A modal dialog for something done without leaving the page: a short form, a setting, a preview. The page behind cannot be used, focus starts on the first control inside and returns where it was, and the close button, Escape or a press outside ask to close through `onClose` (the host decides). Its heading and buttons stay in view while the body scrolls. To ask yes or no before an action use `ConfirmDialog`; for a few controls beside a button, `Popover`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `open` | boolean | yes | Whether it is showing. Keep it mounted and change this. |
| `title` | string | yes | What the dialog is, as its heading: "Add a phone". |
| `description` | string |  | A sentence under the heading. |
| `size` | "sm" \| "md" \| "lg" |  | sm for a question, md for a form, lg for something to read. |
| `hideClose` | boolean |  | Leave out the close button in the corner. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children`: **Contents.** The form, list or picture inside.
- `actions`: **Buttons.** The buttons along the bottom, the main one last.

## Callbacks

- `onClose`: Asked to close: the close button, Escape, or a press outside.

## Example

```tsx
<Dialog
  title="Add a phone"
  description="Scan this code with the phone you want to add."
  children={children}
  actions={actions}
  onClose={…}
/>
```
