# Button

`import { Button } from "@surfaces-ui/components";`

A button: something a person does, named for what happens ("Save changes", never "OK"). One or two a view are `primary`; `danger` is for something that takes away; `quiet` has no fill until pointed at, for a row of small actions. `busy` says the action is running and takes no second press, without dropping focus as a disabled button would. With `href` it is a link drawn as a button. `iconOnly` needs a `label`, which is its name and tooltip.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `children` | string |  | What the button says. |
| `variant` | "default" \| "primary" \| "danger" \| "quiet" |  | How much it asks for attention. Defaults to a plain fill. |
| `size` | "sm" \| "md" |  | "sm" for a dense row of controls. |
| `label` | string |  | The button's name where its words are not drawn (`iconOnly`) or are not enough. |
| `iconOnly` | boolean |  | Draw only the icon. Give `label`. |
| `busy` | boolean |  | The action is running: no second press is taken. |
| `fill` | boolean |  | As wide as what holds it. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `icon`: **Icon.** A picture before the words: an icon from `@surfaces-ui/icons`.

## Example

```tsx
<Button children="Save changes" variant="primary" />
```
