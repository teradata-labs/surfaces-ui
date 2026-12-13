# Breadcrumbs

`import { Breadcrumbs } from "@surfaces-ui/components";`

Where a page sits, as the trail of levels above it: each level a link, the last the page itself. A level with `options` gets a small menu beside it to switch to one of its siblings (another schema, another table) without going up first; a long trail folds its middle into a menu.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string |  | What the trail is, for assistive technology. Defaults to "Breadcrumb". |
| `items` | object[] | yes | `{ id, label, href, options, value, disabled }` for each level, from the top down. Every level but the last is a link back to it, unless `disabled` or it has neither an `href` nor `onNavigate`: then its label is plain text. `options` (`{ value, label, href }`) are its siblings and `value` the one chosen. |
| `maxItems` | number |  | The most levels shown before the middle ones fold into a menu. |

## Callbacks

- `onNavigate`: A level was pressed, with the level and the event (call `preventDefault` to route it yourself).
- `onPick`: A sibling was chosen from a level's menu, with the level and the option.

## Example

```tsx
<Breadcrumbs
  items={[{"id":"sources","label":"Sources","href":"#sources"},{"id":"db","label":"Warehouse","href":"#warehouse","value":"warehouse","options":[{"value":"warehouse","label":"Warehouse"},{"value":"lake","label":"Lake"}]},{"id":"schema","label":"sales","href":"#sales","value":"sales","options":[{"value":"sales","label":"sales"},{"value":"finance","label":"finance"},{"value":"support","label":"support"}]},{"id":"table","label":"orders"}]}
  onNavigate={…}
  onPick={…}
/>
```
