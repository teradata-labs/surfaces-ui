---
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
"@surfaces-ui/next": patch
"@surfaces-ui/components": patch
---

Apps as documents. `AppDocument` holds a whole app: pages on routes ("/orders/[id]"), values every page shares at `/app` (kept in the address or the tab's storage when declared so), and navigation. `parseApp` and `validateApp` check it, including every `navigate`, link and binding against the routes and declared values. `AppView` (`@surfaces-ui/spec/react`) runs one under any router, and `mountApp` (`@surfaces-ui/page`) runs one from a plain HTML page with hash routing. A `DataGrid` with `rowKey` and an `action` opens a row (its key at `/@event/key`), a filter value may be a binding such as `/@route/id`, `navigate` fills a route's brackets from its values, and a `Link` to a path opens in place inside an app. Route parsing moved from `@surfaces-ui/next` to `@surfaces-ui/spec`; `next` exports the same names.
