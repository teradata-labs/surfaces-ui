---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

The prompt an agent is sent to build pages is about half the size, and nothing it could not get back is gone.

- **New: shared props.** `catalogPrompt` says a prop line that is exactly the same in three or more of the components it writes in full (`minHeight`, `action`, `filters`, `emptyMessage` and the like) once, under "Shared props", and each component names it on an `Also takes:` line. `sharedProps: false` writes every prop in every component, as before. `componentDocs` and `catalogDocs` still write every prop. The full analytics prompt goes from 162,208 to 128,924 characters.
- **New: `pageAnalyticsComponents`** (`@surfaces-ui/spec`): the components a data page, report or dashboard is made of. `docs/catalog/agent-prompt.md` is now `catalogPrompt(analyticsCatalog, { components: pageAnalyticsComponents })`, 76,635 characters, with every other component one line under "More components"; `docs/catalog/agent-prompt-full.md` has the whole catalog. `commonAnalyticsComponents` is unchanged.
- **Changed: "More components" is true for every host.** It says to read a listed component's props and example with `component_docs` (or `get_component_docs`) where there is one, and to build with the components written out where there is none.
