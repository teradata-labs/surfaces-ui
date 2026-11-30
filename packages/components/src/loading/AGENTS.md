# `packages/components/src/loading`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `Loading` | What is being waited for, in words, with a small chart beside them or a card sketching a page above them | `label`, `size` (`inline`, `page`), `cards`, `chart`, `picture` |
| `ChartLoader` | One of fifteen small charts that draws itself and keeps moving. Decoration; `Loading` and `WorkingLine` put it with words | `chart`, `seed`, `size` |
| `DraftCard` | A page sketching itself on a card, one to three of them. Decoration | `cards` |
| `WorkingLine` | What an agent or a long job is doing now, with how long it has been. The chat's line while a reply is on its way | `label`, `since`, `seed`, `announce` |

## Rules

- **The words are the content and the motion is decoration.** Every loader is hidden from assistive technology; only the words are read out, and never the time.
- **One chart for one wait.** A loader does not change chart while it is up; `seed` keeps it the same when it is taken down and put back.
- **No pies.** The charts are ones that say something at 40px. A new one goes in `ART` in `ChartArt.tsx`, in a 64 by 40 box, and takes its motion from `data-grow`, `data-line` or `data-flow`.
- **Loaders never end, so their animations are only inside `prefers-reduced-motion: no-preference`**, and their times are multiples of `--sf-ms`, which is set only there. `motion.test.ts` refuses a time written out.
- **Nothing is picked at random or by a clock while drawing**: a server and a browser must draw the same thing.
