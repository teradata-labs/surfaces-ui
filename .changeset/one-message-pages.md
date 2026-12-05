---
"@surfaces-ui/spec": minor
"@surfaces-ui/mcp": patch
---

`pageMessages` sends a whole page as one `createSurface` carrying its components and data, as A2UI v1.0 allows, where it sent `createSurface`, `updateComponents` and `updateDataModel`. Any A2UI v1.0 renderer draws the same surface. The agent prompt (`catalogPrompt`) and the `render_surface` tool now ask for a new surface in one `createSurface` and, after that, only what changed, never the whole surface again. Over the 30 sample starter pages a whole page is about 6% fewer tokens; a change to a dashboard is about a thirteenth of resending it.
