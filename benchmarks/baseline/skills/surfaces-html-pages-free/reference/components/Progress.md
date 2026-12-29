# Progress
Progress toward a total.
- `value`: number | binding | call
- `max` (optional): number | binding | call
- `label` (optional): string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"load","component":"Progress","value":42,"max":100,"label":"Rows loaded"}`
As a tag:
```html
<sf-progress value="42" max="100" label="Rows loaded"></sf-progress>
```
