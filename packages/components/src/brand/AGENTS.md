# `packages/components/src/brand`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `MovingMark` / `SurfacesMark` | The Surfaces UI mark, in motion or still, for a product that shows it | `motion` (`spin`, `stack`, `fan`, `wave`), `size`, `once` |

## Rules

- **Nothing outside this folder imports it.** It is the entry `@surfaces-ui/components/brand`, so a product built on the library shows our mark only when it asks to. Components take a `picture` instead.
- **The frames are data.** `markMotion.ts` gives the layers at a point of the loop, and its tests hold every motion to starting as the logo and never jumping.
- A frame is written with `innerHTML` by hand: only numbers and the mark's own colours may go in.
