# Accordion

`import { Accordion } from "@surfaces-ui/components";`

Sections that open and close under their own headings, for settings, a long form or details most people skip. Each title is a real heading holding a button (`aria-expanded`); arrow keys, Home and End move between titles; a closed section's content is not drawn.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `multiple` | boolean |  | Any number of sections open at once (the default). False: opening one closes the others. |
| `open` | string[] |  | The ids of the open sections, when the host holds them. |
| `defaultOpen` | string[] |  | The ids open at first. |
| `headingLevel` | number |  | The heading level of each title, 2 to 6. Defaults to 3. |
| `variant` | "plain" \| "boxed" |  | Divided by lines, or inside one bordered box. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `children` (required): **The sections.** `AccordionItem`s: each has an `id`, a `title`, an optional `summary` shown beside the title, and its content as children.

## Callbacks

- `onOpenChange`: The ids that would now be open.

## Example

```tsx
<Accordion defaultOpen={["schedule"]} variant="boxed" children={children} onOpenChange={…} />
```
