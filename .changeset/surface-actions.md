---
"@surfaces-ui/spec": minor
---

Two catalog functions a control runs with no host code: `setValue` (`{ path, value }`, `value` may be a binding) writes into the surface's data model, so a multi-step form or a wizard moves between its steps by itself, and `navigate` (`{ to, values? }`) asks the host for a path of this app with a `navigate` event, refusing any other address. When the control that ran `setValue` is hidden by the change, focus moves to the first control the change showed.
