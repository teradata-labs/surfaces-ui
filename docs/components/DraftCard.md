# DraftCard

`import { DraftCard } from "@surfaces-ui/components";`

A page sketching itself on a card, part by part under a pen, then thrown aside for another layout: for while a page is made or opened. Up to three fan out, for several drafts made at once. Decoration: `Loading` with size page puts it with the words that say what is waited for.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `cards` | integer |  | How many cards. Defaults to 1. |

## Example

```tsx
<DraftCard cards={3} />
```
