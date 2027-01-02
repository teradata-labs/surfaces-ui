---
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/spec": minor
---

A button can jump to a part of the same page. `scrollTo` is a new function a control runs (`"action": { "functionCall": { "@call": "scrollTo", "args": { "id": "how-to-join" } } }`): the component with that id is brought into view and given focus, with no agent and no host, so a landing page's call to action works on a page drawn alone. `validatePage` refuses an id that is not on the page. `SurfaceView` gives a component that is jumped to a box of its own (`sf-surface-anchor`); a surface with no jump is drawn as it was.

A page drawn with no agent and no app no longer passes a button that goes to a route it does not have. `navigate` only sends the event `navigate` outside an app's shell, so `validatePage(page, catalog, { events: [] })` and `unheardEvents` now report a control that calls it and say what to write in its place. `catalogPrompt(catalog, { events: [] })` tells the model the same, where it used to ask for "one that goes somewhere": jump to the part of the page that says how, open an address the request gives, or mark a link with no address as a placeholder.

A host that does go somewhere on `navigate` (a site, a page inside an app) lists it: `{ events: ["navigate"] }`. A caller that passes no `events` is unchanged.
