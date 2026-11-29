---
"@surfaces-ui/page": patch
---

`surfaces-connected.js`: a page no longer sends every view's query to the connector at once. The first goes alone, which is when a connector starts and the person is asked to allow it; the rest follow two at a time, and a connector that answers that it is not ready is asked once more. Before, on a connector that was slow to start, some views drew and others failed.
