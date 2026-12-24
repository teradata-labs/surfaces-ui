---
"@surfaces-ui/spec": minor
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/components": minor
---

A page can wait on a choice a person makes in a list or a select, steps can follow the data, and a document the catalog refuses says what would be allowed.

- **Changed: refusal messages.** A wrong enum or literal now reads `gap must be one of "none", 1, 2, 3, 4, 6, 8.`; a number out of range, `must be an integer from 1 to 100.`; a missing prop says what to give, and an unknown key lists the keys the component takes. Lists stop at 12 values with `… (N more)`. A message someone wrote on a schema is kept. A tool or test that matched the old text ("Invalid option", "Unrecognized key") must match the new.
- **New: a `Button`'s `requires` may name a component that holds a choice**: a `RowList` or `DataGrid` with `select`, a `FilterSelect` with `value`, or `Chips` with `selected`. The button is unavailable until a choice is made, and a press says what is missing beside that component and moves focus to it, so a form needs no `visibleWhen` to hide its Continue.
- **New: `visibleWhen` takes `empty: true`**, which holds while nothing is at the path, the opposite of a bare path (a hint shown until a choice is made). **`StepFlow` `current`** takes a number, a step's id or a binding, so it can follow `/step`.
- **Changed: an `action` may hold `event` and `functionCall` together.** The event is sent first, and the call runs unless the surface's contract refused the event. Before, one of them had to be chosen.
- **Changed: focus.** When a form moves to its next step, focus goes to the new step's heading.
