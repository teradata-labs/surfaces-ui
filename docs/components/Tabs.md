# Tabs

`import { Tabs } from "@surfaces-ui/components";`

Switches between several views, one shown at a time. A few tabs are one bar with a thumb under the chosen one (a tab list: one tab stop, Left and Right choose, Home and End go to the ends); where the bar is too narrow it scrolls sideways, with the edge that has more faded and the chosen tab kept in sight. Many tabs (seven or more, or a bar more than twice as wide as its room) are one button that names the chosen tab and its place, "Revenue · 2 of 9", and opens the whole list. Which form is decided when the tabs are first drawn, never while a person is using them. It is what the catalog's `Tabs` draws.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `tabs` | object[] | yes | The tabs, in order. |
| `value` | string |  | The chosen tab's id, when the host holds it. |
| `defaultValue` | string |  | Chosen at first, when the tabs hold it. Defaults to the first tab. |
| `label` | string |  | What the tabs switch between, for assistive technology and on the menu's button: "Section", "View". |
| `overflow` | "auto" \| "scroll" \| "menu" |  | What happens when the tabs do not fit: "scroll" keeps the bar and scrolls it, "menu" is always the button and list, "auto" (the default) chooses by count and width. |
| `menuFrom` | number |  | With `overflow` "auto", this many tabs or more are the button and list. Defaults to 7. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children` (required): **The chosen tab's content.** What the chosen tab shows, or a function of its id.

## Callbacks

- `onChange`: Another tab was chosen, with its id.
- `positionText`: Returns the chosen tab's place as the button says it, from its place (counted from 1) and the number of tabs. Defaults to "2 of 9"; pass your own for another language.

## Example

```tsx
<Tabs
  label="Section"
  tabs={[{"id":"overview","label":"Overview"},{"id":"revenue","label":"Revenue"},{"id":"customers","label":"Customers"},{"id":"products","label":"Products"},{"id":"regions","label":"Regions"},{"id":"channels","label":"Channels"},{"id":"returns","label":"Returns"},{"id":"forecast","label":"Forecast"},{"id":"data-quality","label":"Data quality"}]}
  defaultValue="revenue"
  children={children}
  onChange={…}
  positionText={…}
/>
```
