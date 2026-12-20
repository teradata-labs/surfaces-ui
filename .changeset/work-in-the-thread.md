---
"@surfaces-ui/proto": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/chat": minor
"@surfaces-ui/components": minor
---

Show the work behind a reply in the chat thread. A step can now say what it is part of, what kind it is, which agent ran it, its input, result, progress and verdict, and whether it ran in the background or can be retried. A reply can carry a plan (`agentEvent.plan`). `ToolSteps` nests the steps, times them while they run, keeps a failed step in view with Retry (`useChat.control`), and `PlanCard` draws the plan. Talk now lives inside the composer: while a conversation runs, the message box shows Listening, Thinking or Speaking, with Interrupt and End, and typing still works.
