# Avatar

`import { Avatar } from "@surfaces-ui/components";`

A person or a team as a small picture, or their initials on a tint that is always the same for the same name. Named for assistive technology unless `decorative` (when the name is written beside it). `AvatarGroup` overlaps a few and counts the rest.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `name` | string | yes | Whose it is. Read out, and the source of the initials and the tint. |
| `src` | string |  | A picture's address. Without one, or if it fails to load, the initials are shown. |
| `size` | "sm" \| "md" \| "lg" |  | Defaults to md. |
| `shape` | "circle" \| "square" |  | A circle for a person, a square for a team or a thing. |
| `decorative` | boolean |  | Hidden from assistive technology, for when the name is written beside it. |

## Example

```tsx
<Avatar name="Ada Lovelace" size="lg" />
```
