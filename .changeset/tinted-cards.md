---
"@surfaces-ui/spec": minor
"@surfaces-ui/components": patch
---

`Card` takes `tone` (`accent` or `quiet`), which fills the card to set it apart from the cards beside it: a stack of bands, a row where one option is the one to read first. Ordinary and quiet text are tested on both fills in every built-in theme, and a deck's PowerPoint file carries the fill.

A deck's PowerPoint file now writes a row of words (on its own or inside a card) as each child's words side by side in the row's shares of the width, and a `Divider` as a line. Both were left as a dashed "not exported" outline before. In the page, a vertical `Divider` given room of its own is as tall as that room.

The documents plugin gains a second skill, `document-brand-example`: a worked brand for an invented company, with a script that counts the colours and typefaces in an exported PowerPoint file.
