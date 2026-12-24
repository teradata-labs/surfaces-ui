# Building UI with the Surfaces app catalog

You describe UI as A2UI 1.0 messages, one JSON object per message. The client draws them with its own components; you never write HTML or code.

## Messages

1. `createSurface` — start a surface, once: `{ surfaceId, catalogId: "urn:surfaces:catalog:app:v1" }`, optionally with `sendDataModel`, `metadata` (below), and the surface's first `components` and `dataModel`. Sending it again for a surface that exists is an error.
2. `updateComponents` — add or replace components. Components are a flat list; parents name children by `id`. Exactly one component must have `id: "root"`.
3. `updateDataModel` — set data at a path (`/a/b`). `value` is required; `null` removes what is there. Omit `path` to replace everything.
4. `deleteSurface` — remove a surface.

A new surface is one `createSurface` holding its components and data. After that, send only what changes: `updateComponents` with just the components you add or change (a parent whose `children` changed counts), and `updateDataModel` at the path that changed. Never send a whole surface again to change part of it.

Every message has `"version": "1.0"`.

## Rules

- Use only the components and props listed below. Unknown components or props are rejected.
- Any prop that accepts a binding can be a literal or `{ "@path": "/data/path" }`. Put values that change in the data model and bind to them.
- Inside a repeated child (`children: { componentId, path }`), relative paths such as `{ "@path": "name" }` read from the current item.
- In the props below, `binding` is `{ "@path": "/data/path" }` and `call` is a function call, `{ "@call": "name", "args": { … } }`, which works out a value.
- A control's `action` is one of two things: `{ "event": { "name": "…", "context": { … } } }` sends an event back to you, and `{ "functionCall": { "@call": "name", "args": { … } } }` runs a function that acts (see Functions). A bare `{ "@call": … }` is not an action. Use `setValue` for what the surface can do alone (the next step of a form, a choice) and an event for what needs you.
- Any component takes `visibleWhen: { "path": "/source/kind", "equals": "Table" }` (or `"in": [ … ]`; with neither, anything there will do) and is drawn only while the data model holds that. Use it to show a field only once the choice that needs it is made.
- A component is replaced whole by `updateComponents`. Anything you leave out of it, its `@metadata` included, is gone.
- `@metadata: { extensions: { name: value } }` on a component, and `metadata` on `createSurface`, carry data that is never drawn. Prefix a name with whose it is (`acme_ticket`). Keep one you find on a component when you send that component again.
- SQL must be a single read-only SELECT. Never put user-typed text into SQL; sorting, filtering and paging are done by the components.
- Buttons send an `event` back to you with the `context` you declare. Wait for it; do not assume it happened.
- Values that must be checked and sent together belong in a `Form`: it marks what is required, shows each problem beside its field, and sends nothing while any is wrong. Inside a `Form` a field waits on another with its own `visibleWhen: { "field": "kind", "equals": "Table" }`. Loose inputs check themselves (`required`, `min`, `max`, `pattern`); a Button waits for them only when it names their ids in `requires`, and then sends nothing until each is in order.

## Getting the reply you need

- In `createSurface`, the `surfaces_expects` extension declares what you need back: an event name mapped to a JSON Schema for that event's context, e.g. `"metadata": { "extensions": { "surfaces_expects": { "approve": { "type": "object", "properties": { "budget": { "type": "number", "minimum": 1 } }, "required": ["budget"] } } } }`. An event that does not match is not sent; you are told why instead.
- The `surfaces_theme` extension, in the same place, styles this surface alone: `{ "preset": "Ink", "mode": "dark" }`.
- `sendDataModel: true` sends the whole data model (everything the person typed) with each event.
- Every turn tells you each surface as it stands: its data model, how the person left controls (sorts, filters, columns, in the same props you set), and problems with what you drew. Fix problems with new messages; keep a person's control changes unless asked to change them.

## Functions

- `formatString`, args `{ value: string }` → string: Builds text from a template. "${path}" is replaced by the data model value at that path. "${path|not chosen yet}" gives the words to use while there is no value there (nothing, or empty text), so a summary of a form never reads as a gap.
- `formatNumber`, args `{ value: any, decimals?: number, grouping?: boolean }` → string: Formats a number with grouping and a fixed number of decimals.
- `formatCurrency`, args `{ value: any, currency: string }` → string: Formats a number as money in the given ISO 4217 currency.
- `formatDate`, args `{ value: any, format?: "date" | "time" | "datetime" }` → string: Formats a date or time. "format" is "date", "time" or "datetime".
- `setValue`, args `{ path: string, value: any }` → void: Sets a value in the surface's data model, as an input does, with no agent and no host: the next step of a form (`/step`), a choice, a selection. `value` may be a binding, to copy one value to another place. It acts, so it is run from a control's `action`: `{"functionCall":{"@call":"setValue","args":{"path":"…","value":"…"}}}`.
- `navigate`, args `{ to: string, values?: object }` → void: Goes to another route of the app: a path (`/orders`, `/customers/42`), or a route with a value in brackets filled from `values` (`{ "to": "/orders/[id]", "values": { "id": { "@path": "/@event/key" } } }`). In an app, `values` may also carry a value the app keeps in the address, by its name (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }`), so the page it opens can read what was chosen at `/app/region`. An app's shell goes there; elsewhere it sends the `navigate` event with `to`, the path. Only a path on this app is allowed, never a web address. It acts, so it is run from a control's `action`: `{"functionCall":{"@call":"navigate","args":{"to":"…","values":"…"}}}`.
- `run`, args `{ operation: string, args?: object, matching?: string, then?: any }` → void: Runs an operation the server defines: a record saved, a ticket closed, a row deleted. `operation` is its id, written out (never a binding). `args` are its arguments, each a value or a binding (`{ "id": { "@path": "/@route/id" } }`). `matching` is the id of a data component on the page: the operation then applies to every row its query matches. `then` is one `navigate` or `setValue` call that runs once the operation is done; in it `/@run/<this component's id>/result` holds what the operation answered. The server checks the arguments and who is asking, and asks the person to approve where the operation needs it. Only operations the app lists may be run. It acts, so it is run from a control's `action`: `{"functionCall":{"@call":"run","args":{"operation":"…","args":"…","matching":"…","then":"…"}}}`.
- `openUrl`, args `{ url: string }` → void: Opens a web link in a new tab. Only http and https links are allowed. It acts, so it is run from a control's `action`: `{"functionCall":{"@call":"openUrl","args":{"url":"…"}}}`.

## Components

### Text
A heading, paragraph or caption. `color` sets it back ("muted") or picks it out in the theme's accent ("accent"); left out, each variant has its usual colour.
- `text`: string | binding | call
- `variant` (optional): "h1" | "h2" | "h3" | "h4" | "h5" | "body" | "caption"
- `color` (optional): "default" | "muted" | "accent" — The colour of the words: the text colour, a quieter one, or the theme's accent. Never the only way something is told apart.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"title","component":"Text","text":"Revenue this quarter","variant":"h2"}`

### Row
Places children side by side. Wraps on narrow screens unless `wrap` is false. Children share the width equally unless `widths` gives each its share, or `sizes` says how each is sized (content width, fill, or fixed pixels); `sizes` wins over `widths` when both have one entry per child. `gap` and `padding` are steps of the theme's spacing scale.
- `children`: array of string | { componentId: string, path: string }
- `widths` (optional): array of number — The share of the width each child takes, one per child: [2, 1] makes the first twice as wide as the second. Used when it has one entry per child and `sizes` is not used.
- `sizes` (optional): array of ("hug" | "fill" | { fixed: number, 24 to 1600 }) — How each child is sized, one per child: "hug" keeps its content's width and does not grow, "fill" grows to share the space left, { fixed: 240 } is that many pixels wide. Used when it has one entry per child, in place of `widths`. Narrow screens stack the children unless `wrap` is false.
- `wrap` (optional): boolean — Whether children move onto a new line when they do not fit, and stack on narrow screens. Defaults to true; false keeps them on one line, each shrinking to fit.
- `gap` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space between children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, around the children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to "none".
- `justify` (optional): "start" | "center" | "end" | "spaceBetween" | "spaceAround" | "spaceEvenly" | "stretch"
- `align` (optional): "start" | "center" | "end" | "stretch"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"stats","component":"Row","children":["revenue","orders"]}`

### Column
Stacks children top to bottom. Use it as the root of most surfaces. `gap` and `padding` are steps of the theme's spacing scale.
- `children`: array of string | { componentId: string, path: string }
- `gap` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space between children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, around the children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to "none".
- `justify` (optional): "start" | "center" | "end" | "spaceBetween" | "spaceAround" | "spaceEvenly" | "stretch"
- `align` (optional): "start" | "center" | "end" | "stretch"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"root","component":"Column","children":["title","stats","chart"]}`

### Grid
Lays children out in columns that wrap onto new rows. Use it for dashboards: a row of numbers, then charts side by side. Columns are equal unless `widths` gives each its share, as when a person resizes them by hand. Children in a row are stretched to the tallest one; set `align: "start"` when the row mixes content of different heights, such as a chart beside a form, so each keeps its own height. `gap` is a step of the theme's spacing scale, between rows and columns alike.
- `children`: array of string | { componentId: string, path: string }
- `columns` (optional): integer, 1 to 6 — Columns per row. Defaults to 2. Narrow screens use one.
- `widths` (optional): array of number — The share of the width each column takes, one per column: [2, 1] makes the first twice as wide as the second. Used when it has one entry per column; otherwise columns are equal.
- `align` (optional): "start" | "center" | "end" | "stretch" — Where each child sits in the height of its row. Defaults to stretch: every child as tall as the tallest. Use start for mixed content, so each keeps its own height.
- `gap` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space between children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"tiles","component":"Grid","columns":3,"children":["revenue","orders","average"]}`

### Card
A bordered container for one child, to group related content. `padding` is a step of the theme's spacing scale.
- `child`: string — ID of a child component.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, around the children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"panel","component":"Card","child":"chart"}`

### Icon
An outline icon, read aloud only with a `label`. Give none beside words that say the same.
- `name`: icon name — Its meaning, lower case, hyphenated: add edit remove search filter warning success person file database table measure pivot left-join. Try others: a wrong one is refused with the closest.
- `size` (optional): 16 | 20 | 24
- `label` (optional): string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"icon","component":"Icon","name":"undo"}`

### Masthead
What opens a page that should read as a report, not a dashboard: a title in the theme's display face, with a kicker over it, a standfirst under it and a row of short facts. `layout` draws it as one of the built-in looks does; leave it out and it follows the look named by the theme (`Broadsheet`, `Swiss`, `Zine`, `Atlas`, `Logbook`), or is plain under any other. One to a page, first.
- `title`: string | binding | call
- `kicker` (optional): string | binding | call — A short line over the title: the publication, the series, the edition.
- `standfirst` (optional): string | binding | call — A sentence or two that says what the page shows.
- `meta` (optional): array of string — Short facts in a row: a date, a source, an issue number.
- `layout` (optional): "plain" | "broadsheet" | "swiss" | "zine" | "atlas" | "logbook" — How it is drawn. Defaults to the look the theme names, or `plain`.
- `level` (optional): integer, 1 to 4 — The title's heading level. Defaults to 1.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"masthead","component":"Masthead","kicker":"The retail ledger","title":"Orders held through the autumn","standfirst":"Twelve months of orders by channel, with the stores still far ahead.","meta":["December 2026","Sample data"],"layout":"broadsheet"}`

### SectionHead
What opens a part of a page under a Masthead: a heading in the theme's display face, with a number or short label and a caption. `layout` works as a Masthead's does; use the same one down a page.
- `title`: string | binding | call
- `label` (optional): string | binding | call — A number or short label set with the heading: "02", "Plate IV", "Markets".
- `caption` (optional): string | binding | call — A line under the heading.
- `layout` (optional): "plain" | "broadsheet" | "swiss" | "zine" | "atlas" | "logbook" — How it is drawn. Defaults to the look the theme names, or `plain`.
- `level` (optional): integer, 1 to 4 — The heading's level. Defaults to 2.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"trend-head","component":"SectionHead","label":"02","title":"Orders by month","caption":"Stores, web and app, January to December.","layout":"swiss"}`

### Divider
A thin line between sections.
- `axis` (optional): "horizontal" | "vertical"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"rule","component":"Divider"}`

### SideNav
Navigation down the side of a surface: groups of items, with the current one marked. Open, it sits beside the content. A person can collapse it to a strip of icons, which opens over the content under a pointer or the keyboard and folds again afterwards (it never covers anything outside the surface). In a narrow surface or on a narrow screen it is always the strip. Give each item an `icon`, since the strip shows only that (one without shows its first letter), and a `count` where things wait for a person. `footerItems` sit at the foot, apart from the groups: settings, help. An item with `href` is a link (http and https only; in an app, a route of the app such as `/orders` is too, and opens in place); one without sends the event with its `id`. Bind `current` to a data path to mark the item for what is showing.
- `label` (optional): string — What the navigation is for, for assistive technology.
- `groups`: array of { label?: string, items: array of object }
- `footerItems` (optional): array of { id: string, label: string, href?: string, icon?: icon name, count?: integer, 0 to 9999, countOf?: string } — Items at the foot, apart from the groups.
- `current` (optional): string | binding | call — The id of the item for what is showing.
- `pinned` (optional): boolean — Whether it starts open beside the content. Defaults to true; false starts it as the strip of icons.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **select**: When an item without a link is chosen. Adds `id` (the item's id).
Example: `{"id":"nav","component":"SideNav","label":"Sections","groups":[{"label":"Sales","items":[{"id":"overview","label":"Overview","icon":"home"},{"id":"orders","label":"Orders","icon":"table","count":4,"countOf":"orders to review"}]}],"footerItems":[{"id":"settings","label":"Settings","icon":"settings"}],"current":"overview","action":{"event":{"name":"navigate"}}}`

### Tabs
Switches between several children, one visible at a time.
- `tabs`: array of { title: string | binding | call, child: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"views","component":"Tabs","tabs":[{"title":"Chart","child":"chart"},{"title":"Table","child":"table"}]}`

### Button
A control that sends an event back to the agent, or runs a function that acts. Its label is a child Text. A function call takes the event's place: `"action": {"functionCall": {"@call": "openUrl", "args": {"url": "https://example.com/start"}}}` opens a link, `setValue` (`"args": {"path": "/step", "value": 2}`) changes the surface's data with no agent, so a Next button can show a form's next step, and `navigate` (`"args": {"to": "/orders"}`) asks the host for another route.
- `child`: string — ID of a child component.
- `variant` (optional): "default" | "primary" | "borderless"
- `action`: { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `requires` (optional): array of string — Ids of inputs (TextField, NumberField, ChoicePicker, CheckBox, DateTimeInput) this button waits for. While any of them is missing or wrong the button is marked unavailable; a press then sends nothing, has each say what is wrong beside it and moves to the first. An input that is not shown (`visibleWhen`) is not waited for.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **press**: When pressed. Carries only the context declared in the action.
Example: `{"id":"refresh","component":"Button","child":"refresh-label","variant":"primary","action":{"event":{"name":"refresh","context":{"region":{"@path":"/region"}}}}}`

### TextField
A labelled text box. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `multiline` (optional): boolean
- `placeholder` (optional): string
- `help` (optional): string | binding | call — A sentence under the field: what to enter, or why it is asked.
- `maxLength` (optional): integer
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `pattern` (optional): string — A regular expression the whole text must match; a value that does not is said so beside the field.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"note","component":"TextField","label":"Note","value":{"@path":"/review/note"},"multiline":true}`

### NumberField
A labelled number box. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `min` (optional): number — A number below it is said so beside the field.
- `max` (optional): number — A number above it is said so beside the field.
- `step` (optional): number
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"threshold","component":"NumberField","label":"Alert above","value":{"@path":"/threshold"},"min":0,"step":50}`

### ChoicePicker
Pick one of a few options: radio buttons for four or fewer, a list for more. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `options`: array of string
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"region","component":"ChoicePicker","label":"Region","value":{"@path":"/region"},"options":["Europe","Americas","Asia"]}`

### CheckBox
A yes-or-no box. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"include-returns","component":"CheckBox","label":"Include returns","value":{"@path":"/includeReturns"}}`

### DateTimeInput
A date, or a date and time (kept in UTC). The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `mode` (optional): "date" | "datetime"
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"from","component":"DateTimeInput","label":"From","value":{"@path":"/from"},"mode":"date"}`

### Slider
A number chosen along a range, with its value shown in words. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `min`: number
- `max`: number
- `step` (optional): number
- `help` (optional): string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"confidence","component":"Slider","label":"Confidence","value":{"@path":"/confidence"},"min":0,"max":100,"step":5}`

### Form
A form that checks what a person enters and submits it. Give the fields and their rules; the form draws a labelled input for each, shows errors beside them and sends nothing while any is wrong. A field with `visibleWhen: { field, equals }` is asked for only once another field holds that value. When the page has a forms backend, values go to the form with this `formId` there (the backend decides where they are stored; you never name a table); either way your event receives them. Use it instead of loose inputs and a Button whenever values must be checked or kept.
- `formId`: string
- `title` (optional): string | binding | call
- `description` (optional): string | binding | call
- `fields`: array of { name: string, label: string, type: "text" | "longtext" | "number" | "integer" | "boolean" | "date" | "datetime" | "choice", required?: boolean, options?: array of string, min?: number, max?: number, step?: number, maxLength?: integer, pattern?: string, help?: string, placeholder?: string, visibleWhen?: { field: string, equals?: any, in?: array } }
- `values` (optional): binding — Where the entered values live in the data model, to prefill them or show them elsewhere.
- `submitLabel` (optional): string
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **submit**: After the values pass every check and, when the page has a forms backend, after it stored them. Adds `formId` (the form), `values` (the values as stored), `submissionId` (the backend's id, or empty with no backend).
Example: `{"id":"case-review","component":"Form","formId":"case-review","title":"Review this alert","fields":[{"name":"decision","label":"Decision","type":"choice","options":["Fraud","Not fraud","Needs more information"],"required":true},{"name":"amount_at_risk","label":"Amount at risk","type":"number","min":0},{"name":"note","label":"Note","type":"longtext","maxLength":500}],"values":{"@path":"/review"},"submitLabel":"Save decision","action":{"event":{"name":"case_reviewed"}}}`

### Markdown
Formatted text: headings, lists, tables, links and code. Use it for explanations longer than a line.
- `text`: string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"notes","component":"Markdown","text":"Revenue is **up 5%**.\n\n- Europe leads\n- Returns are flat"}`

### Image
A picture. `src` is a name the page knows (for example one it gave you), never a web address you choose: the page decides whether and where it loads, and when it does not know the name the `alt` text is shown in its place. Always describe what it shows in `alt`, which is required (an empty string only for decoration). Give `caption` for a line beneath it. `fit` and `maxHeight` keep it from taking over a layout.
- `src`: string | binding | call — The name of the image, as the page gave it to you. Not loaded as written.
- `alt`: string | binding | call — What the image shows, for anyone who cannot see it.
- `caption` (optional): string | binding | call
- `width` (optional): integer, 24 to 1600 — The most it is wide, in pixels. It never grows past its container.
- `height` (optional): integer, 24 to 1600 — A fixed height in pixels; the image then fills that box by `fit`.
- `fit` (optional): "contain" | "cover" — How a fixed height is filled: the whole image ("contain", the default) or edge to edge, cropped ("cover").
- `maxHeight` (optional): integer, 24 to 1600 — The most it is tall, in pixels.
Example: `{"id":"photo","component":"Image","src":"attachment-1","alt":"A bar chart of monthly revenue, rising through the year","caption":"Revenue by month","fit":"contain","maxHeight":320}`

### Link
A link to a web page. Only http and https addresses are shown as links; in a site, a path on the site ("/pricing") is too, and opens in place.
- `text`: string | binding | call
- `url`: string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"docs","component":"Link","text":"Metric definitions","url":"https://example.com/metrics"}`

### ThemeSwitch
Changes how the whole page looks, at once: a built-in theme, light or dark, the accent colour, corner radius, font, density, display face, chrome or chart colours. Leave out what should stay as it is. The person sees what changed and can undo it. To style only your own surface, put the same fields in `createSurface.theme` instead.
- `preset` (optional): "Ink" | "Aurora" | "Sand" | "Berry" | "Harbor" | "Moss" | "Mono" | "High contrast" | "Broadsheet" | "Swiss" | "Zine" | "Atlas" | "Logbook"
- `mode` (optional): "system" | "light" | "dark"
- `accent` (optional): string — A hex colour for buttons, links and selection.
- `radius` (optional): number, 0 to 28
- `font` (optional): "system" | "rounded" | "serif" | "mono"
- `density` (optional): "comfortable" | "compact"
- `display` (optional): "body" | "didone" | "grotesque" | "condensed" | "old-style" | "mono" — The face of headings and headline figures, from faces a device already has. "body" is the theme's own font.
- `chrome` (optional): "panes" | "rules" | "outlines" — "rules" draws figures, cards and tables with lines alone, for a report; "outlines" gives each a hairline box with no fill, for a form or a log; "panes" gives each its filled box, for a dashboard.
- `dataFace` (optional): "body" | "display" — "display" sets a figure's label, a table's headings and cells and a chart's axis text in the display face; "body" in the theme's own font.
- `chartTone` (optional): "full" | "muted" | "ink" — Chart colours led by the accent, with the colours beside it at full strength ("full"), quietened ("muted"), or greys of the text first ("ink"). A quiet set holds fewer colours, so use it where charts have four series or fewer.
- `seriesOrder` (optional): "Classic" | "Aurora" | "Sand" | "Ink" | "Berry" | "Moss" — A tested order of chart colours.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"look","component":"ThemeSwitch","preset":"Aurora","mode":"dark"}`

### RecordForm
One record, shown and changed: a ticket, a customer, a booking. It reads the record with `sql` and `recordKey` (one row; the key is bound as a filter, never written into the SQL) and saves it by running the operation `save.operation`, which the server defines. The fields are that operation's arguments (label, type, required, options and limits are the server's): `fields` only chooses which to show and in what order, and a column the operation does not take is shown to read. Never describe a field here. `sql` must read every column the operation takes. Give `version` (a column that changes with each save) so a save over someone else's change is refused and the person keeps what they typed. With no `recordKey`, `sourceId` and `sql`, it is a form for a new record: `save.operation` creates it, and `save.then` can go to its page with the key the operation answered (`{ "@path": "/@run/<this id>/result/id" }`). The record is at `/@record/<this id>` for other components to read; what the person changed and has not saved is at `draft` (`/draft/<this id>` unless given). The app asks before leaving unsaved changes. Deleting is not part of it: use a Button that runs a delete operation.
- `label`: string — What the record is, for assistive technology and the question asked before leaving: "Ticket".
- `sourceId` (optional): string | binding | call — Where the record is read from. Leave out, with `sql` and `recordKey`, for a new record.
- `sql` (optional): string | binding | call — A single read-only SELECT statement that reads every column the operation takes. The key goes in `recordKey`, never in the SQL.
- `recordKey` (optional): { column: string, value: string | number | binding } — Which record. Leave out for a new one.
- `fields` (optional): array of string — Which fields to show, in order: arguments of the operation to edit, other columns of `sql` to read. Left out: every argument.
- `save`: { operation: string, then?: call, label?: string } — How it is saved. The server checks the values and who is asking, and asks the person to approve where the operation needs it.
- `version` (optional): string — A column of `sql` that changes whenever the record does, sent with a save. The operation takes an argument of the same name.
- `mode` (optional): "read" | "edit" — "read" shows the record with an Edit button; "edit" (the default) opens on the fields.
- `draft` (optional): binding — Where the unsaved changes are kept, by field. Defaults to `/draft/<this id>`.
- `back` (optional): string — A route of the app to offer when the record is not found: "/tickets".
- `errorMessage` (optional): string | binding | call — What to say in place of the engine's error text when the record cannot be read.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"ticket","component":"RecordForm","label":"Ticket","sourceId":"support","sql":"SELECT id, subject, status, assignee, resolution, version FROM tickets","recordKey":{"column":"id","value":{"@path":"/@route/id"}},"fields":["subject","status","assignee","resolution"],"save":{"operation":"update-ticket","then":{"@call":"navigate","args":{"to":"/tickets"}}},"version":"version","back":"/tickets"}`

## A complete example

```json
{"version":"1.0","createSurface":{"surfaceId":"main","catalogId":"urn:surfaces:catalog:app:v1","components":[{"id":"root","component":"Column","children":["title"]},{"id":"title","component":"Text","text":{"@path":"/title"},"variant":"h2"}],"dataModel":{"title":"Hello"}}}
{"version":"1.0","updateDataModel":{"surfaceId":"main","path":"/title","value":"Hello again"}}
```
