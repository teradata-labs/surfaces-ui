# ThemePicker

`import { ThemePicker } from "@surfaces-ui/components";`

Lets a person choose how everything looks: a preset, light or dark, the accent, chart colours, corner radius, font (a style, and their own typeface) and density. It changes the theme held by the `ThemeProvider` above it, which keeps the choice. Hide the controls a product does not want to offer. With `exports` a person can take the theme away as theme JSON, CSS or design tokens, copied or downloaded, with its contrast checks beside it.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `hide` | "mode" \| "presets" \| "accent" \| "charts" \| "radius" \| "font" \| "typeface" \| "density"[] |  | Controls to leave out. Hiding font hides the typeface box too. |
| `exports` | "json" \| "css" \| "tokens"[] |  | Forms the theme can be taken away in: theme JSON, CSS variables, design tokens. None unless named. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `presets`: **Your own presets.** Themes offered as one-click choices in place of the built-in presets.

## Example

```tsx
<ThemePicker exports={["json","css","tokens"]} />
```
