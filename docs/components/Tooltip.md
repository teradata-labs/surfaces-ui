# Tooltip

`import { Tooltip } from "@surfaces-ui/components";`

A few words shown beside one control while it is pointed at or has focus. It describes the control (`aria-describedby`), so it is read after the control's own name and never replaces it: a button with only an icon still needs a label. It stays while the pointer is on it, goes on Escape, and holds nothing to press (use `Popover` for that). Never put anything a person must read in one: touch has no hover.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `text` | string | yes | A few words about the control. |
| `delay` | number |  | Milliseconds to wait after the pointer arrives. Focus shows it at once. Defaults to 400. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children` (required): **The control.** The one button, link or input it describes.

## Example

```tsx
<Tooltip text="Copies a link anyone can open" children={children} />
```
