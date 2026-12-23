---
"@surfaces-ui/components": patch
---

Fixed: a `FilterSelect` held the option's position, not its value. Each option's `value` attribute was its index in the list (`"1"` for "Silver"), which a form post, a script or an assistive test read as the answer; the filter and the bound `value` path always got the right value. The attribute is now the value as text (and a number or an empty text keeps its own key), so what is stored, shown and read from the control agree.
