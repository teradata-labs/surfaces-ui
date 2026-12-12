# GeoMap

`import { GeoMap } from "@surfaces-ui/components";`

A measure by place: each shape of a map shaded by its value, from zero, on the theme's sequential ramp. The host brings the shapes as GeoJSON (countries, states, its own territories); the component ships no geography and fetches none. The engine groups and sums, the same numbers are in a table under the map, and values with no shape are named, never dropped silently.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | A single read-only SELECT statement. |
| `nameProperty` | string |  | The feature property that names a shape, matched against the `region` column. Defaults to "name". |
| `region` | string | yes | The column that says which shape a row belongs to. |
| `map` | string |  | In place of `shapes`: the name of a map the host offers through `MapShapesProvider`. |
| `projected` | boolean |  | The shapes are already drawn flat, x across and y down, as the Albers files of `us-atlas` are. Without it coordinates are longitude and latitude. |
| `value` | object | yes | What each shape is shaded by. |
| `format` | "number" \| "percent" \| "currency" |  | How values are written. |
| `height` | number |  | The map's height in pixels. Defaults to 360. |
| `label` | string |  | What the map shows, for assistive technology. |
| `emptyMessage` | string |  | Shown when no row matches a shape. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `shapes` (required): **The shapes.** A GeoJSON `FeatureCollection`: the host's own territories, or countries or states from a source it may use (the demo here uses `us-atlas` and `world-atlas`; in the playground set `region` to `country` and the query to `SELECT * FROM country_sales` for the world). Each feature is named by `nameProperty`.

## Callbacks

- `onRegionClick`: A place was pressed, on the map or in its table: its name and value.

## Example

```tsx
<GeoMap
  sourceId="demo"
  sql="SELECT * FROM state_sales"
  region="state"
  value={{"column":"sales","aggregate":"sum","label":"Sales"}}
  format="currency"
  height={420}
  shapes={shapes}
  onRegionClick={…}
/>
```
