# ThemePicker

`import { ThemePicker } from "@surfaces-ui/components";`

Lets a person choose how everything looks: a preset, light or dark, the accent, chart colours, corner radius, font (a style, and their own typeface) and density. It changes the theme held by the `ThemeProvider` above it, which keeps the choice. Hide the controls a product does not want to offer. With `level: "full"` it sets everything a theme holds, and with `exports` a person can take the theme away as theme JSON, CSS or design tokens, copied or downloaded, with its contrast checks beside it.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `hide` | "mode" \| "presets" \| "name" \| "accent" \| "palette" \| "charts" \| "radius" \| "font" \| "typeface" \| "fonts" \| "density" \| "contrast"[] |  | Controls to leave out. Hiding font hides the typeface boxes too. |
| `level` | "basic" \| "full" |  | basic: what a person chooses for themselves. full: everything a theme holds (its name, the page, panel and text colours of each mode, fonts for headings and code, font files, more contrast), for making a theme to hand on. |
| `exports` | "json" \| "css" \| "tokens"[] |  | Forms the theme can be taken away in: theme JSON, CSS variables, design tokens. None unless named. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `presets`: **Your own presets.** Themes offered as one-click choices in place of the built-in presets.

## Example

```tsx
<ThemePicker level="full" exports={["json","css","tokens"]} />
```
