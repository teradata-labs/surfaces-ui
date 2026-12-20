---
"@surfaces-ui/proto": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/chat": minor
"@surfaces-ui/agent-loom": minor
"@surfaces-ui/components": minor
---

Show the work behind a reply in the chat thread. A step can now say what it is part of, what kind it is, which agent ran it, its input, result, progress and verdict, and whether it ran in the background or can be retried. A reply can carry a plan (`agentEvent.plan`). `ToolSteps` nests the steps, times them while they run, keeps a failed step in view with Retry (`useChat.control`), and `PlanCard` draws the plan. Talk now lives inside the composer: while a conversation runs, the message box shows Listening, Thinking or Speaking, with Interrupt and End, and typing still works.

A parent step's steps start folded under a line that follows the latest change beneath it, and open on a press, when one fails or waits on the person, or when the agent marks a step `reveal`.

A parent step's line can be written as sentences: pass `workLines="prose"` to `Chat`, `AnalyticsChat` or `MessageList` (`lines` on `ToolSteps`). Short stays the default.

The work behind a reply starts folded, even while it runs: its head says how long it has run and what it is doing, and it opens on a press, or on its own for a failed or waiting step or one the agent asks to show.

What any agent harness sends (tool calls by name, with SQL or an error and a duration) is drawn the same way however many calls come together: one folded head per group, a line of what each call was given, and a failure's reason on its row. A failed call opens the work only when it can be retried. `guessLanguage` reads SQL that opens with a comment as SQL.

A finished reply folds its work (plan, steps and the words between them) under one line, "Worked for 0:07 · 6 tool calls · 1 failed", so its answer, components and conclusion stand on their own; a step the person can retry stays in view under that line. `replyWork` says which parts are the work.

The work's head has no border: a small loader and breathing words while it works, a ticked list when done, and the chevron after the words.

A query an agent ran shows its result as a table, a chart, a report builder or its SQL: in its step (Result), and under a reply that drew nothing. `QueryResult` takes `views`, with `report` and `sql` added. Only one loader shows while a reply works, and the chevron sits by the head's last word.

A step's time sits beside the step, and the plan card and progress bars are as wide as their content, not the whole reply.

Every chevron in the work follows its words, so a step's status mark is the only thing before its title.

A retried step runs again in its own row as "Attempt 2", with the failed run kept under Detail, and the reply stays folded while it does. `Step.attempt` lets an agent give the count itself.

An agent can rewrite words its reply already holds with `agentEvent.textEdit(find, replace, reason)` (`TextEdit`), so a conclusion a retry changes updates in place; the chat shows "Updated" with the earlier wording behind it.

Retries work on any harness: a call run again under a new id is drawn as the next attempt in the failed row (`Step.retry_of`, or the same tool and input), Retry carries the step in words (`StepControl.about`) for agents that read text, `toolCallingAgent` reruns its own calls on Retry, offers Retry for errors that may pass (`transientError`) and gives models `revise_answer`, and Loom marks such failures retryable. An edit finds its words loosely. Only the reply being written draws again while it streams, and only the latest reply runs its result query as it is drawn.
