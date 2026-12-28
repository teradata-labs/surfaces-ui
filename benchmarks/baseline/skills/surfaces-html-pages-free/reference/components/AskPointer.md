# AskPointer
A line in a thread that points back to an `AskCard` still waiting on the person: "Waiting on you: <question>. Go to the question". It scrolls to the card and focuses it.
- `question`: string | binding | call
- `target`: string — The id of the AskCard component it points to.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"database-pointer","component":"AskPointer","question":"Which database should I load the tables into?","target":"database"}`
As a tag:
```html
<sf-ask-pointer
  question="Which database should I load the tables into?"
  target="database"
></sf-ask-pointer>
```
