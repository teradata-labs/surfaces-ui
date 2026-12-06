---
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/components": minor
---

Three things for a host that draws a prototype or a product as an app (`AppView`):

- A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
- `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
- `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.
