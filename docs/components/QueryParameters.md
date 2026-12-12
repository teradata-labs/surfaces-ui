# QueryParameters

`import { QueryParameters } from "@surfaces-ui/components";`

Inputs for the named values in a saved query (`:region`, `{{ since }}`), so a person fills them in without editing SQL. Values never go into the SQL text: `bindParameters` rewrites the markers to `?` and hands the values over beside the statement.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sql` | string | yes | The query. Its named markers become the inputs. |
| `parameters` | object[] |  | What is known about a marker: `{ name, label, type, options, optional, help }`. A marker with none is a text box named for itself. |
| `values` | object | yes | The values now, by marker name. |
| `runLabel` | string |  | The button's words. Defaults to "Run". |
| `label` | string |  | The form's name. |

## Callbacks

- `onChange`: The values after a change.
- `onRun`: Run was pressed with everything filled in: `{ sql, values, missing }`, the SQL with `?` markers.

## Example

```tsx
<QueryParameters
  sql="SELECT * FROM orders WHERE region = :region AND ordered_at >= :since AND amount >= :min_amount"
  parameters={[{"name":"region","label":"Region","options":[{"value":"North"},{"value":"South"},{"value":"East"},{"value":"West"}]},{"name":"since","label":"Since","type":"date"},{"name":"min_amount","label":"Least amount","type":"number","optional":true}]}
  values={{"region":"North","since":"2026-11-01"}}
  onChange={…}
  onRun={…}
/>
```
