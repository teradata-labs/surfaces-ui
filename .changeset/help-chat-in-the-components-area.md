---
"@surfaces-ui/components": patch
"@surfaces-ui/chat": patch
---

The help chat (`MiniChat`) can be seen and tried in the Components area, not only on the Chat page.

- **A help chat part on `Chat` and `AnalyticsChat`.** Their component pages switch the help chat (`replyActions.help`) on and off apart from the rest of the reply toolbar. Turned on, each finished reply has a help button that opens `MiniChat`; the JSX shown includes `replyActions={{ help }}` only then. The help agent on these pages is a script, not a model.
- **`MiniChat` has a page of its own.** A host can place it from a help button of its own, about one reply (`about`, a `ReplyContext`) or about nothing in particular. Its props and callbacks are described in `docs/components/MiniChat.md`, and `miniChatDoc` is exported with the chat's other app components.
- **App component parts can name one entry of a prop.** `describeAppComponent` accepts a part such as `replyActions.help`, and `appComponentCode` writes it into that prop. A component with no attributes is written `<Name />`, without a stray space.
