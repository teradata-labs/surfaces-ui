# PermissionPrompt

`import { PermissionPrompt } from "@surfaces-ui/components";`

A question waiting for a yes or no before something is done on a person's behalf: an assistant about to change a file, an app asking to use the calendar. It sits in the page where the work is, never takes focus by itself, says exactly what will happen (`details`, and anything more as children, such as a `DiffView`), and its no is as easy to reach as its yes. While an answer is on its way (`answering`) neither button takes another press. For a question about a person's own action use `ConfirmDialog`; for an agent's request in a chat thread, the chat package's `ApprovalCard`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `asker` | string |  | Who is asking: "Your assistant is asking". |
| `title` | string | yes | What is asked, as a question with a yes or no answer. |
| `details` | string[] |  | What exactly will happen, as short lines. |
| `allowLabel` | string |  | The yes button, named for what happens. Defaults to "Allow". |
| `denyLabel` | string |  | The no button. Defaults to "Not now". |
| `danger` | boolean |  | For something that takes away or cannot be undone. |
| `answering` | "allow" \| "deny" |  | An answer is on its way. |
| `error` | string |  | What went wrong sending the answer. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children`: **More to see.** The change itself, or a preview, before deciding.

## Callbacks

- `onAllow`: The person said yes.
- `onDeny`: The person said no. Nothing should have happened.

## Example

```tsx
<PermissionPrompt
  asker="Your assistant is asking"
  title="Add “Dentist” to your calendar?"
  details={["Tuesday at 3 pm","A reminder an hour before"]}
  allowLabel="Add it"
  onAllow={…}
  onDeny={…}
/>
```
