import type { ReactNode } from "react";

/** The charts drawn while something is waited for. */
export type LoaderChart = "stacked" | "combo" | "scatter" | "gantt" | "heatmap" | "sankey" | "funnel" | "table" | "bars" | "rows" | "line" | "area" | "histogram" | "pareto" | "confusion";

/** Each chart in a 64 by 40 box. `data-s` is which colour a mark takes, `data-i` its place in the order they appear. */
const ART: Record<LoaderChart, ReactNode> = {
  stacked: [[12, 9, 6], [16, 7, 10], [9, 12, 5], [18, 8, 9], [13, 11, 11]].map((bar, i) => (
    <g key={i} data-i={i} data-grow="up">
      {bar.map((h, s) => (
        <rect key={s} x={4 + i * 12} y={38 - bar.slice(0, s + 1).reduce((a, b) => a + b, 0)} width={8} height={h - 0.75} data-s={s + 1} />
      ))}
    </g>
  )),
  combo: (
    <>
      {[14, 20, 16, 25, 22].map((h, i) => (
        <rect key={i} x={4 + i * 12} y={38 - h} width={8} height={h} rx={1} data-s="1" data-i={i} data-grow="up" />
      ))}
      <polyline pathLength={1} points="8,20 20,13 32,17 44,6 56,9" data-line="2" />
    </>
  ),
  scatter: [[8, 32, 3], [17, 24, 2.5], [25, 29, 4], [32, 17, 3], [40, 21, 2.5], [47, 10, 4], [57, 7, 3]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} data-s={(i % 2) + 1} data-i={i} data-grow="dot" />),
  gantt: [[4, 20], [14, 24], [22, 14], [32, 22], [46, 14]].map(([x, w], i) => <rect key={i} x={x} y={2 + i * 7.5} width={w} height={5} rx={2.5} data-s={(i % 3) + 1} data-i={i} data-grow="along" />),
  heatmap: [3, 5, 2, 8, 6, 4, 7, 9, 5, 3, 2, 6, 10, 7, 4, 5, 3, 8, 6, 2, 9, 4, 7, 5].map((v, n) => (
    <rect key={n} x={3 + (n % 6) * 9.8} y={2 + Math.floor(n / 6) * 9.4} width={8.8} height={8.4} rx={1} fillOpacity={v / 10} data-s="1" data-i={(n % 6) + Math.floor(n / 6)} data-grow="dot" data-cell />
  )),
  sankey: (
    <>
      {["M7 8C30 8 34 7 57 7", "M7 15C30 15 34 24 57 24", "M7 30C30 30 34 14 57 14", "M7 34C30 34 34 33 57 33"].map((d, i) => (
        <path key={d} d={d} pathLength={1} data-flow={i < 2 ? "1" : "2"} data-i={i} />
      ))}
      {[[4, 4, 15, 1], [4, 26, 11, 2], [57, 3, 15, 3], [57, 20, 17, 3]].map(([x, y, h, s], i) => (
        <rect key={i} x={x} y={y} width={3} height={h} rx={1} data-s={s} />
      ))}
    </>
  ),
  funnel: [58, 44, 30, 18].map((w, i) => <path key={w} d={`M${32 - w / 2} ${2 + i * 9.5}H${32 + w / 2}L${32 + w / 2 - 5} ${10 + i * 9.5}H${32 - w / 2 + 5}Z`} data-s="1" fillOpacity={1 - i * 0.18} data-i={i} data-grow="out" />),
  bars: [18, 30, 22, 36, 26].map((h, i) => <rect key={i} x={4 + i * 12} y={38 - h} width={8} height={h} rx={1} data-s="1" data-i={i} data-grow="up" />),
  rows: [54, 43, 31, 20].map((w, i) => <rect key={i} x={4} y={3 + i * 9.5} width={w} height={6} rx={1} data-s="1" data-i={i} data-grow="along" />),
  line: (
    <>
      <polyline pathLength={1} points="4,30 15,20 26,25 37,10 48,16 60,5" data-line="1" />
      <polyline pathLength={1} points="4,35 15,31 26,33 37,24 48,27 60,19" data-line="2" data-i={2} />
    </>
  ),
  area: (
    <>
      <path d="M4 38V28L18 18L32 23L46 9L60 14V38Z" data-s="1" fillOpacity={0.3} data-i={4} data-grow="rise" />
      <polyline pathLength={1} points="4,28 18,18 32,23 46,9 60,14" data-line="1" />
    </>
  ),
  // Bars that touch, over a range: what tells a histogram from a bar chart.
  histogram: [4, 9, 17, 28, 35, 30, 20, 11, 5].map((h, i) => <rect key={i} x={4 + i * 6.2} y={38 - h} width={5.9} height={h} data-s="1" data-i={i} data-grow="up" />),
  // The largest first, with the running total over them.
  pareto: (
    <>
      {[30, 20, 12, 8, 5].map((h, i) => (
        <rect key={i} x={4 + i * 12} y={38 - h} width={8} height={h} rx={1} data-s="1" data-i={i} data-grow="up" />
      ))}
      <polyline pathLength={1} points="8,23 20,13 32,8 44,5 56,3" data-line="2" />
    </>
  ),
  // What was predicted against what was so: strong along the diagonal.
  confusion: [9, 2, 1, 2, 8, 2, 1, 3, 10].map((v, n) => (
    <rect key={n} x={11 + (n % 3) * 14.4} y={1 + Math.floor(n / 3) * 12.8} width={13.4} height={11.8} rx={1} fillOpacity={v / 10} data-s={n % 4 === 0 ? "1" : "2"} data-i={(n % 3) + Math.floor(n / 3)} data-grow="dot" data-cell />
  )),
  table: (
    <>
      <rect x={3} y={2} width={58} height={6} rx={1} data-s="1" data-i={0} data-grow="along" />
      {[0, 1, 2].map((r) => [[3, 20], [27, 12], [45, 16]].map(([x, w], c) => <rect key={`${r}${c}`} x={x} y={13 + r * 9} width={w! - r * (c + 1)} height={3.5} rx={1.75} data-s="0" data-i={r + c + 1} data-grow="along" />))}
    </>
  ),
};

/** Every loader chart. */
export const LOADER_CHARTS: LoaderChart[] = ["stacked", "scatter", "gantt", "line", "heatmap", "histogram", "funnel", "combo", "rows", "sankey", "area", "confusion", "bars", "table", "pareto"];

/** One chart, drawing itself and then moving where motion is allowed (`.sf-chart-art` in styles.css). */
export function ChartArt({ kind }: { kind: LoaderChart }) {
  return (
    <svg className="sf-chart-art" viewBox="0 0 64 40" data-chart={kind}>
      {ART[kind]}
    </svg>
  );
}
