# `packages/components/src/form`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

`Form` (`Form.tsx`).

## Rules

- **A date and time field keeps a moment in UTC and shows it on the reader's own clock.** The box is the browser's `datetime-local`, which reads and writes local time with no zone. What a person types is turned into the moment in UTC (`new Date(typed).toISOString()`), which is what `checkSubmission` stores; what is shown is that moment back on the local clock (`localDateTime`), never the stored text with its `Z` cut off. Showing the UTC digits made the time jump by the reader's offset as soon as it was chosen (14:30 in Los Angeles read back as 22:30) and move again with each change. It could not be seen on a machine set to UTC, which is what CI and most containers are, so `Form.test.tsx` sets `process.env.TZ` for each case; a new test of anything that turns a date into text should do the same. A value written with no zone (`2026-12-12T09:05`, as an agent might send) is read as local and shown as written.
- A date field (`type: "date"`) is a plain `YYYY-MM-DD` with no time and no zone, so it has nothing to convert. `QueryParameters` (`src/history`) keeps a date and time exactly as typed, with no conversion, and so does not have this problem.
