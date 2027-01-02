---
"@surfaces-ui/data": patch
"@surfaces-ui/components": patch
---

A date filter set by a page or an agent now works on a page that carries its own rows. A filter in its plain form writes a date as text (`{ column: "month", op: "between", values: ["2025-05-01", "2026-04-30"] }`), and `memoryDataSource` (so `pageDataSource`) compared that text with the column's dates and matched no row: every figure and chart bound to the filter went blank. It now reads ISO date text as a time when the column is a date or a timestamp. Engines that run SQL were not affected.

`FilterBar` says `between`, `in` and `not_in` in words on a filter's chip ("month is between 2025-05-01 and 2026-04-30") where it drew "?".
