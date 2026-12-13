# `packages/components/src/text`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `Markdown` / `CodeBlock` / `HighlightedCode` | Model or human text, rendered as elements and never as HTML; code highlighted by theme tokens (JSON, SQL, TS/JS, shell, proto, YAML, CSS); an image only where the host gives its address (its description otherwise), a numbered list keeps its own numbers, and a wide table is a focusable region ; `CodeBlock`'s Copy says when the browser did not allow it (an alert above the code) and leaves the code selected; a copy button anywhere uses `copyText`, which answers false when the clipboard is refused or missing | `text`, `onRunSql`, `inline`, `headingStart`, `resolveLink`, `resolveImage`, `openLink` (a link the host follows in place); `code`, `language`, `onRun`, `label`, `bare` (helper: `highlight`) |
| `DiffView` (`diffLines`, `parseUnifiedDiff`) | A change to text line by line: plus and minus signs as well as tints, each changed line read as added or removed, a count of each first; scrolls sideways and by keyboard | `lines` (`{ kind: same, added, removed or gap; text }`), `label`, `numbers`, `clipped`, `maxHeight` |

- **`DiffView` draws lines; it does not own the comparison.** `diffLines(before, after, { context })` is a longest-common-run comparison for texts of a few thousand lines (what both ends share is skipped first, so a small change in a long text is cheap); a host with a patch uses `parseUnifiedDiff`, and one whose server already made the lines passes them. Tints are the success and danger colours mixed into the background at 16%, so the text keeps its own contrast.
