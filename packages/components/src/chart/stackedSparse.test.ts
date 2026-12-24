import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { buildChartOption } from "./option.js";
import { chartValues, readValueMap } from "../data/values.js";

// Three tiers over four months, and a tier has no row for some of them: stacked parts stack by position, so every part must hold one datum per x.
const month = (n: number) => `2026-0${n}-01T00:00:00.000Z`;
const sparse = [
  { tier: "GOLD", m: month(1), n: 5 },
  { tier: "BRONZE", m: month(1), n: 7 },
  { tier: "SILVER", m: month(2), n: 3 },
  { tier: "BRONZE", m: month(2), n: 4 },
  { tier: "GOLD", m: month(3), n: 6 },
  { tier: "SILVER", m: month(4), n: 2 },
  { tier: "GOLD", m: month(4), n: 1 },
];
const totals = new Map<string, number>();
for (const row of sparse) totals.set(row.m, (totals.get(row.m) ?? 0) + row.n);
const timeFields = [new Field("tier", new Utf8()), new Field("m", new TimestampMillisecond()), new Field("n", new Float64())];
const categoryFields = [new Field("tier", new Utf8()), new Field("m", new Utf8()), new Field("n", new Float64())];
type Built = { dataset: { source: Record<string, unknown>[] }[]; series: { type: string; stack?: string; name: string; datasetIndex: number }[] };

for (const type of ["bar", "area"] as const) {
  for (const axis of ["time", "category"] as const) {
    for (const horizontal of [false, true]) {
      for (const mapped of [false, true]) {
        it(`${type} on a ${axis} axis${horizontal ? ", on its side" : ""}${mapped ? ", with a values map" : ""}: one datum per x in every part, zeros where a row is missing, tops equal the totals`, () => {
          const option = buildChartOption({
            type,
            x: "m",
            stacked: true,
            horizontal,
            splitBy: "tier",
            series: [{ column: "n", label: "Members" }],
            fields: axis === "time" ? timeFields : categoryFields,
            rows: sparse,
            ...(mapped ? { values: chartValues(readValueMap({ BRONZE: { label: "Bronze", color: 2 }, SILVER: { label: "Silver", tone: "neutral" }, GOLD: { label: "Gold", tone: "warning" } }).map!, ["#p1", "#p2", "#p3"], { neutral: "#n", info: "#i", success: "#s", warning: "#w", danger: "#d" }) } : {}),
            palette: ["#p1", "#p2", "#p3"],
          }) as unknown as Built;
          expect(option.series).toHaveLength(3);
          const xs = [month(1), month(2), month(3), month(4)];
          const sums = new Map<string, number>();
          for (const one of option.series) {
            const source = option.dataset[one.datasetIndex]!.source;
            expect(source.map((row) => row.m)).toEqual(xs);
            for (const row of source) sums.set(row.m as string, (sums.get(row.m as string) ?? 0) + Number(row.n));
          }
          expect([...sums.entries()]).toEqual([...totals.entries()]);
          // The missing ones are zeros: SILVER has no January or March row.
          const silver = option.dataset[option.series.findIndex((one) => /silver/i.test(one.name))]!.source;
          expect(silver.map((row) => row.n)).toEqual([0, 3, 0, 2]);
          // From the foot up in a fixed order, all in one stack.
          expect(new Set(option.series.map((one) => one.stack)).size).toBe(1);
        });
      }
    }
  }
}
