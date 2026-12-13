# MenuButton

`import { MenuButton } from "@surfaces-ui/components";`

A button that opens a short list of things to do or choose: a row's other actions ("more"), a sort order, a check list of what to show. Its entries are `MenuOption`s (`onSelect`, and with `role` and `checked` a radio or check box; `danger`; `keepOpen` for a check list), grouped under headings with `MenuGroup`. Down and Up move between entries, Home and End go to the ends, Escape closes with focus back on the button, and a choice closes it. Built on `Popover`, so it stays inside the window. For a right click use `useContextMenu`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What the button says and the menu's name: "Sort". |
| `summary` | string |  | What is chosen now, after the label: "Newest first". |
| `iconOnly` | boolean |  | Draw only the icon; the label is still its name and tooltip. |
| `quiet` | boolean |  | No fill until pointed at. |
| `align` | "start" \| "end" |  | Which edge of the button the menu lines up with. |
| `disabled` | boolean |  |  |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children` (required): **Entries.** `MenuOption`s, in `MenuGroup`s where they fall into kinds.
- `icon`: **Icon.** A picture before the label: an icon from `@surfaces-ui/icons`.

## Example

```tsx
<MenuButton label="Sort" summary="Newest first" children={children} />
```
