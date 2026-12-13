---
"@surfaces-ui/proto": minor
"@surfaces-ui/data": minor
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Alerts on a number. A rule is one summarised number from a read-only query held against a limit: above it, below it, or outside a range. `alerts.proto` is the contract (`AlertService`), `Alerts` the interface a team implements, `checkAlert(rule, dataSource)` the plain function a backend calls from its own scheduler, and `memoryAlerts` the reference for tests and demos. `AlertList` shows each alert's state, last value, since when and how its last checks went, with check now, mute, "Tell me" and delete; `AlertEditor` writes or changes one and can try it before saving. Both are catalog components, so an agent can propose an alert for a person to save. The library schedules nothing and sends nothing: your backend runs the checks and tells the subscribers.
