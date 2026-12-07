---
"@surfaces-ui/components": minor
"@surfaces-ui/chat": minor
---

Agent help in `CodeEditor` and `SqlEditor`: pass `assist` (an `EditorAssist`) for suggestions shown greyed after a pause in typing (Tab takes one), a Fix on each marked problem as one undoable change, and Explain, each saying who answered. `agentEditorAssist(backend)` in `@surfaces-ui/chat` makes one from any `AgentBackend`.
