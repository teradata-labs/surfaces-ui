---
"@surfaces-ui/components": patch
---

A `values` map that gives a value a tone by another common word (`negative`, `bad`, `critical`, `error`, `alert`, `late`, `caution`, `warn`, `at-risk`, `positive`, `good`, `ok`) now draws that value in the catalog's tone instead of grey, and tells the page's author the catalog name. `toneOf` is the one place that reads a tone word.
