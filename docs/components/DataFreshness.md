# DataFreshness

`import { DataFreshness } from "@surfaces-ui/components";`

When data was last updated, whether that is on time, and who answers for it: the line under a dataset's or a dashboard's title. It takes what the host knows as plain props and asks no backend. The state is said in words and backed by a shape, never colour alone.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `updatedAt` | string |  | When the data was last updated, as an ISO time. |
| `expectedEvery` | string |  | How often it is meant to arrive: "15m", "6h", "1d", "2w". With it the line says on time, late (up to twice that) or stale. |
| `owners` | object[] |  | `{ name, src }` for each person who answers for the data. |
| `variant` | "line" \| "card" |  | A line under a title, or a bordered card of its own. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `source`: **Where it comes from.** A few words or a link: "Nightly load from billing".

## Example

```tsx
<DataFreshness
  updatedAt="2026-12-12T02:00:00Z"
  expectedEvery="1d"
  owners={[{"name":"Ada Lovelace"},{"name":"Bo Diaz"},{"name":"Cy Okafor"}]}
  variant="card"
  source={source}
/>
```
