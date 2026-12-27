---
"@surfaces-ui/components": minor
"@surfaces-ui/data": minor
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

A shorter prompt for agents that build pages, and a search box. The generated page prompt (`docs/catalog/agent-prompt.md`) is now less than half its size: it writes the components a page, report or dashboard is made of in full (`pageAnalyticsComponents`), lists the rest by one line for the `component_docs` tool, and says a prop line once when three or more components share it (`sharedProps`, on by default in `catalogPrompt`). Every component in full is in `agent-prompt-full.md`. `FilterSearch` is a labelled search box over one text column that writes a `contains` filter into a page's shared filter list (`withTextFilter` and `textOfFilters` in `@surfaces-ui/data`). A `Row` child that is not drawn no longer keeps its share of the width.
