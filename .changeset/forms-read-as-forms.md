---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/runtime": minor
---

Forms drawn from a surface read as forms by default.

- **A choice that depends on one not yet made is shown, disabled.** A list or select whose `visibleWhen` waits for another answer is drawn as its own field, disabled, saying "Choose supplier first", and gives way to the real choice once the answer is there; a section that holds it, and a text box that waits, do the same. The runtime has a new `waiting` slot for it.
- **Progress is slim.** A `StepFlow` whose steps are only names is one row of names under bars, with "Step 2 of 3" in a narrow container, in place of a card taller than the first field. A step with `detail` keeps the list.
- **A form has a measure.** A surface with several inputs is held to 44em and centred.
- **An unavailable button is still a button, and says why.** A Button that waits for inputs (`requires`) is drawn as the neutral fill with muted words instead of faded, and says under itself "Still needed: Full name · Email"; pressing it still says what is wrong at each field.
