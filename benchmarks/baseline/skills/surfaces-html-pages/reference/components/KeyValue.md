# KeyValue
A short list of labelled facts.
- `items`: array of { label: string | binding | call, value: string | binding | call | number | binding | call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"facts","component":"KeyValue","items":[{"label":"Source","value":"lake"},{"label":"Rows","value":{"@path":"/rows"}}]}`
As a tag:
```html
<sf-key-value
  items='[{"label":"Source","value":"lake"},{"label":"Rows","value":{"@path":"/rows"}}]'
></sf-key-value>
```
