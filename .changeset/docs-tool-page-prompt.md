---
"@surfaces-ui/mcp": minor
---

The `get_component_docs` tool is shorter to read.

- **Changed: `get_component_docs`** with no `component` returns the page prompt for the analytics catalog (the components a page is made of in full, the others one line each; `components` in the options names another set), and still returns one component's docs on request, which a listed component needs before it is used.
