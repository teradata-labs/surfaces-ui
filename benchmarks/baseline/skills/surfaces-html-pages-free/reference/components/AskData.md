# AskData
A question box that answers from the catalog and cites the tables it used.
- `sourceId` (optional): string | binding | call
- `contextPackId` (optional): string
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"ask","component":"AskData","sourceId":"lake"}`
As a tag:
```html
<sf-ask-data source-id="lake"></sf-ask-data>
```
