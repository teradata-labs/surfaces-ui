---
"@surfaces-ui/page": patch
---

Two windows presenting the same deck follow each other in a Claude artifact.

- A move is now told between a browser's own windows as well as through the host's records, so a second window of the same browser follows at once. Through the records alone a move could arrive as late as the host's next refresh, about half a minute.
- A window that begins presenting while another already is goes to that window's slide and leaves it there. Before, it told its own first slide and pulled the presenter back to it.
- A window that stops presenting says so, so the next one to begin starts where it is.
