# ToastProvider

`import { ToastProvider } from "@surfaces-ui/components";`

Holds an app's toasts: put it once around the app, and anything inside calls `const toast = useToast()` then `toast("Copied")` or `toast("Removed", { action: { label: "Undo", onSelect } })`. A toast is a passing word that something a person just did has worked. Each is announced from one live region without moving focus, waits while pointed at or focused, stays four seconds (ten with an action) and has a button that takes it away. Not for anything that must be read or acted on: that is a `Notice`, which stays.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `limit` | number |  | How many may show at once. Defaults to 3. |
| `placement` | "bottom" \| "bottom-end" \| "top" \| "top-end" |  | Where they sit in the window. Defaults to the bottom centre. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children` (required): **The app.** Everything that may show a toast.

## Example

```tsx
<ToastProvider placement="bottom" children={children} />
```
