---
"@surfaces-ui/spec": minor
"@surfaces-ui/agent": minor
"create-surfaces": patch
---

A smaller agent prompt. `catalogPrompt` and `surfaceAgentPrompt` take `components`: those are written in full and the rest of the catalog is listed with one sentence each. `componentDocs(catalog, names)` writes the rest on demand, and `componentDocsTool` in `@surfaces-ui/agent` gives it to a model as the read-only `component_docs` tool. `commonAnalyticsComponents` is a default set (19 of the analytics catalog's 70); with it the repo's agent prompt is about 42% of its full size. The app `create-surfaces` writes uses both.
