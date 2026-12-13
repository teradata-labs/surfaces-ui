---
"@surfaces-ui/agent": minor
"@surfaces-ui/agent-openai": patch
"@surfaces-ui/agent-anthropic": patch
"@surfaces-ui/components": minor
"@surfaces-ui/chat": patch
---

An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).
