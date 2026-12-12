# `packages/components/src/map`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `GeoMap` | A measure by place: each shape of a map shaded by its value (countries, states, sales territories) | `sourceId`, `sql`, `shapes` (GeoJSON), `nameProperty`, `region`, `value` (`column`, `aggregate`), `filters`, `format`, `height`, `label`, `onRegionClick` (helpers: `buildMapOption`, `matchRegions`, `shapeNames`) |

## Rules

- **The host brings the shapes.** `GeoMap` ships no geography: `shapes` is a GeoJSON `FeatureCollection` the host supplies (its own territories, or countries from a source it is licensed to use), and a row is matched to a shape by the feature property `nameProperty` (default `name`). Nothing is fetched from the network and no tiles are drawn.
- **The engine does the summing.** One grouped query (`region`, the measure); the page only matches names to shapes.
- **A map is never the only reading.** Shading is the theme's sequential ramp from zero; every value is also in a table under the map ("Show as table"), which is where the keyboard and a screen reader reach each place, and where a place is pressed when `onRegionClick` is given. Values with no shape, and shapes with no value, are named in a note beneath, never dropped silently.
- A map shows where; it compares sizes poorly (a large shape looks like a large value). For ranking, sorted bars beside it are the better chart.
