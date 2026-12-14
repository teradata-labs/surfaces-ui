---
"@surfaces-ui/components": minor
"@surfaces-ui/chat": patch
---

Dates and times in forms are chosen on the library's own controls, and every code view is highlighted.

- **Dates and times.** `Form`, `RecordForm` and `DateTimeInput` no longer draw the browser's date box. A date is a `DateField`; a date and time is a `DateField`, the new `TimeField` and the zone the two are read in (yours, UTC or any other), kept as one moment in UTC and written beneath in UTC. Changing the zone shows the same moment on another clock and never changes the value. `TimeField` reads a time typed on either clock (`14:30`, `2:30 pm`) and offers the hours and minutes as buttons on a 12-hour or 24-hour clock. `Calendar` has a list for the month and one for the year. `DateField` takes `id`, `labelledBy`, `name`, `required` and `disabled`. New helpers: `parseTime`, `formatTime`, `hourCycleOf`, `zonedMoment`, `zonedParts`, `zoneOffset`, `zoneText`, `localZone`, `zoneList`.
- **Buttons beside a box.** The calendar's button is a bordered button the same height as its box, and an icon-only `Popover` button centres its icon.
- **`ContextBuilder`** draws what the agent receives: Markdown as headings and tables, JSON highlighted. Copy still gives the text as written.
- **`Markdown`** no longer reads an underscore inside a word as emphasis, so `orders.customer_id` keeps its underscores.
- **Code views.** `AlertEditor`'s query, a lineage link's expression and a chat tool step's JSON or SQL are highlighted, and an approval's JSON details are edited in the JSON code editor. `guessLanguage` says whether text nobody named a language for is JSON or SQL.
