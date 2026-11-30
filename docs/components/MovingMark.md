# MovingMark

`import { MovingMark } from "@surfaces-ui/components/brand";`

The Surfaces UI mark in motion, for a product that shows it: hand it to `Loading` or `ErrorPage` as their picture. It is in an entry of its own (`@surfaces-ui/components/brand`), so an app that does not ask for it neither shows nor ships it.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `motion` | "spin" \| "stack" \| "fan" \| "wave" | yes | Spin: each layer spins on its point and lands on the last. Stack: one lands after another, without end. Fan: they slide apart and back. Wave: a ripple runs up them. |
| `size` | number |  | Its width in px. Defaults to 132. |
| `once` | boolean |  | Goes through once and comes to rest, for a page that stays up. |

## Example

```tsx
<MovingMark motion="spin" size={160} />
```
