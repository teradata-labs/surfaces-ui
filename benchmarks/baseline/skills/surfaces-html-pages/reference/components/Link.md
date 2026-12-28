# Link
A link to a web page. Only http and https addresses are shown as links; in a site, a path on the site ("/pricing") is too, and opens in place.
- `text`: string | binding | call
- `url`: string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"docs","component":"Link","text":"Metric definitions","url":"https://example.com/metrics"}`
As a tag:
```html
<sf-link text="Metric definitions" url="https://example.com/metrics"></sf-link>
```
