---
"@surfaces-ui/components": patch
---

A date and time field in a `Form` (and the catalog's `DateTimeInput` with `mode: "datetime"`) keeps the time a person chose on screen. Away from UTC it jumped by the reader's offset as soon as it was chosen (2:30 in the afternoon in Los Angeles read back as 10:30 at night) and moved again with each further change, because the stored UTC moment was shown as if it were local time. The value stored is unchanged: the same moment, in UTC.
