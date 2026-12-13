// Stands in for every `echarts/*` import in the bundle: the page loads ECharts
// itself (window.echarts, the full build, every chart already registered), so
// the bundle borrows it instead of carrying its own copy.

type ECharts = { init: (...args: unknown[]) => unknown; registerMap: (...args: unknown[]) => unknown };

function page(): ECharts {
  const found = (globalThis as { echarts?: ECharts }).echarts;
  if (!found) throw new Error("Charts need ECharts: load echarts.js before surfaces-page.js.");
  return found;
}

/** The full build already has every chart and component, so there is nothing to register. */
export function use(_parts: unknown): void {}

export function init(...args: unknown[]): unknown {
  return page().init(...args);
}

/** A map's shapes, given to the page's ECharts under a name (`GeoMap`). */
export function registerMap(...args: unknown[]): unknown {
  return page().registerMap(...args);
}

// Named parts the components register with `use`; the full build has them already.
export const BarChart = {};
export const FunnelChart = {};
export const GraphChart = {};
export const HeatmapChart = {};
export const LineChart = {};
export const MapChart = {};
export const PieChart = {};
export const SankeyChart = {};
export const ScatterChart = {};
export const TreemapChart = {};
export const AriaComponent = {};
export const DataZoomComponent = {};
export const DatasetComponent = {};
export const GridComponent = {};
export const LegendComponent = {};
export const MarkLineComponent = {};
export const TooltipComponent = {};
export const VisualMapComponent = {};
export const CanvasRenderer = {};
export const LabelLayout = {};
