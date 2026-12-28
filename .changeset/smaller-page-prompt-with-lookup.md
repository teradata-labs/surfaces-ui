---
"@surfaces-ui/spec": minor
---

A smaller page prompt for an agent that can look a component up.

- **`corePageAnalyticsComponents`**: `pageAnalyticsComponents` without nine specialist components (`specialistPageComponents`: MetricTree, CohortGrid, SmallMultiples, TreeTable, GeoMap, DecisionCard, StepFlow, Masthead, SideNav). Pass it as `catalogPrompt(catalog, { components })` when the agent has the `component_docs` tool (`componentDocsTool` in `@surfaces-ui/agent`): the nine are then listed by one line each and read when a page needs one. The prompt is about a fifth shorter (`docs/catalog/agent-prompt-core.md`).
- An agent with no such tool keeps `pageAnalyticsComponents`, which is unchanged.
