---
"@surfaces-ui/chat": minor
"@surfaces-ui/components": patch
---

Chat: while a reply is on its way the conversation says in words what the agent is doing (the step under way, writing, drawing) instead of "Working…", and keeps saying it once the reply has begun. A host says it itself with `ChatMessage.progress`; `workingWords` is what is said otherwise. `UsageGauge` takes `empty`, the words shown while the context is not known. Its spacing lines up with the composer.
