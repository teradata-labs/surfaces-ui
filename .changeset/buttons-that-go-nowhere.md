---
"@surfaces-ui/document": patch
"@surfaces-ui/spec": patch
---

A page drawn with no agent and no app no longer passes a button that goes to a route it does not have. `navigate` only sends the event `navigate` outside an app's shell, so `validatePage(page, catalog, { events: [] })` and `unheardEvents` now report a control that calls it, and say to open a web address the request gave (`openUrl`) or to leave the control out and say the step in words. `catalogPrompt(catalog, { events: [] })` tells the model the same, where it used to ask for "one that goes somewhere".

A host that does go somewhere on `navigate` (a site, a page inside an app) lists it: `{ events: ["navigate"] }`. A caller that passes no `events` is unchanged.
