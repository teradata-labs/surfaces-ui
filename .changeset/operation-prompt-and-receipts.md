---
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/components": minor
"@surfaces-ui/spec": patch
---

An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
