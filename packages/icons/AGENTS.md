# `packages/icons`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/icons` | One set of outline icons from two sources: a subset of Lucide (`scripts/lucide.mjs`, from the pinned `lucide-static`, a dev dependency only) and Surfaces UI's own data icons (`drawings/*.svg`). `Icon` draws any of them; `undoIcon` is the drawing named `undo`, importable from the package or `@surfaces-ui/icons/icons/undo`. `ICON_NAMES`, `IconName` and `isIconName` are the names alone; `@surfaces-ui/icons/all` (`ICONS`) is every drawing, for choosing one at run time. With no drawings in them: `/groups` (`ICON_GROUPS`), `/info` (`ICON_INFO`: source, category, meaning, other words) and `/search` (`searchIcons`). The guide is [docs/icons.md](../../docs/icons.md). `iconFrame` is the shared frame, for a drawing outside the set. |

## Rules

- **One weight, `--sf-icon-stroke`.** Drawings hold geometry only; `iconFrame` gives the weight, caps, joins and colour. Never set a stroke width on an icon or a part of one.
- **A name says what the icon means**, never its shape or its source: `undo`, not `undo-2`. Names are public, so renaming one is a breaking change. One drawing has one name.
- **Look in Lucide first.** Draw one only when Lucide has no good one. Drawings are original; never copy another library's.
- **The drawing rules are tested** (`icons.test.tsx`): a 24 grid, lines inside 2 to 22, outline only, no colour of its own. A Lucide icon that breaks one goes in the exceptions there; one of ours is redrawn.
- **How ours match Lucide**: whole units where they can be, corners of 2 on a large shape and 1 on a small one, about 3 units between the middles of parallel lines (less closes up at 16px), and no more ink than Lucide's `table`. `scripts/joins.mjs` writes the joins: two whole circles, and two lines through the part the join keeps. Dashes for the dropped part broke into specks at 16px. Never leave the circles open on their outer sides: two such circles interlocked are a fashion house's logo.
- **Every icon has a meaning and other words** in `scripts/meanings.mjs`, which search reads; a test fails without them. Keep them out of the drawings, so importing one icon carries no text.
- `src/icons`, `src/named.ts`, `src/names.ts`, `src/groups.ts`, `src/info.ts` and `src/all.ts` are generated: `pnpm --filter @surfaces-ui/icons gen`. A test fails when they are stale.
- **Every file in `src/icons` is an entry point** (`./icons/*` in `package.json`), so the folder holds one file for each icon and nothing else; a test fails otherwise. The list of them all is `src/named.ts`, one folder up: as `icons/index.ts` it was `@surfaces-ui/icons/icons/index` by accident. `tsc` does not clear `dist`, so delete `dist/icons/index.*` from a checkout built before the move.
- **Lucide's license stays in NOTICE** (ISC, and MIT for what it took from Feather), which is copied to every package. To move to another Lucide version, change the pin, the notice and its version, and look at the contact sheet.
- **Look at every new icon at real size** on the playground's Icons page (`/icons/`), at 16px on a screen of ordinary density too.
- `ControlIcon`, `WorkspaceIcon` and `ChatIcon` draw through `iconFrame`. Only `add`, `close`, `undo` and `redo` take their drawing from here; the rest of those sets differ visibly from Lucide's and keep their own shapes.
