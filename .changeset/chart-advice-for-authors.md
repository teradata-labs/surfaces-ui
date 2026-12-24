---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/chat": minor
"@surfaces-ui/devtools": minor
"@surfaces-ui/mcp": minor
---

A chart no longer prints advice about its own shape to the people reading it: the advice goes to whoever made the page, and to the agent that drew it.

- **Changed: `Chart`'s `advice` is off unless it is `true`.** Before, every chart wrote a line under itself ("25 bars in a row hide the trend they make. Better: …") and a screen reader read it out. A host that relied on that line gives `advice` (or `SurfaceView`'s new `authoring`, below). `advice={false}` still turns it off altogether, `onAdvice` for it too. The Explorer and QueryResult's chart tool, where the person is the author, pass it, so they look as before.
- **New: `onAdvice(notes)` on `Chart`**, called with the advice (and a note when a `values` map could not be read) whenever there is any and it changes, unless `advice` is `false`, for a host that wants to show it somewhere of its own.
- **New: `SurfaceView` takes `authoring`** and `useAuthoring()` reads it. A chart in a surface shows its advice in place only while it is set; the page studio in `@surfaces-ui/chat` sets it while a person arranges the page. A surface in a page that is only read never shows it.
- **New: the agent is told.** A chart in a surface reports its advice as a note of kind `advice.chart` through `onContext`, whoever is looking. `turnText` in `@surfaces-ui/agent` lists such notes in their own paragraph, "Advice on what you drew (not errors: …)", apart from what the person did, and the devtools show it under "Likely cause" as information, not a fault. The MCP app page does the same: a chart drawn by `show_chart`, `show_dashboard` or `render_surface` sends its advice to the model as context, never as an error. The surface stays valid, and nothing is added to `surfaceErrors`.
