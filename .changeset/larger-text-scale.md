---
"@surfaces-ui/tokens": minor
"@surfaces-ui/components": minor
---

Text is larger by default, so a page reads like one set by hand rather than like a dense tool.

- **Changed: the base sizes.** Body text is 16px (14px in the compact density, was 14 and 13). A small size is never under 13px (12px compact) and the smallest never under 12px. Controls and rows grow with it (a control is 36px, a row 40px; 28 and 32 compact), and a table's cells are one step under body (`--sf-font-size-cell`).
- **Changed: the `bold` scale** grows its supporting text with its headings: body one pixel larger, captions never under 14px, and the first title at most about 3.5 times body.
- **New: `--sf-font-size-lead`**, the size of the line under a page title: a step above body, a quarter above it in `bold`. In a landing layout the words under headings (steps, questions, plans, the footer) are body size or larger.
- **Changed: headings and chart titles break into even lines** (`text-wrap: balance`) and paragraphs avoid a lone last word; chart text follows the base size.
