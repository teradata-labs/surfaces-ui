import { type ChartValues, chartWords } from "../data/values.js";
import { LABEL_FONT, type MarkChart, type MarkSettings, GAP, labelNumber, labelScale, measureWith } from "./marks.js";
import { truncateLabel } from "./labels.js";
import { type AxisFormat, naturalOrder } from "./option.js";

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}

export interface FlowNode {
  /** The node's name as the rows give it. */
  key: string;
  /** What it is called on the chart: its words from a `values` map or `words`, else its key. */
  name: string;
  /** Columns from the left: the longest path of flows that reaches it. */
  depth: number;
  /** What passes through it: the larger of what flows in and what flows out. */
  value: number;
  /** Its colour, and so its ribbons': from the `values` map when it lists the node. Absent for every other node, which is drawn neutral. */
  color?: string;
}

/**
 * The nodes of a set of flows with the column each belongs to, what passes through each and its colour. A flow back
 * to a node already upstream (a loop) cannot be drawn by ECharts and is left out of the depths, not the totals.
 * Only a node the author mapped (a `values` map, or a colour the page pinned) has a colour: colour carries one thing, so
 * the others are drawn neutral (`flowSeries`) and never take a hue that could be read as a status.
 */
export function flowNodes(links: FlowLink[], values?: ChartValues, pinned: Record<string, string> = {}): FlowNode[] {
  const keys = [...new Set(links.flatMap((link) => [link.source, link.target]))];
  const incoming = new Map<string, number>(keys.map((key) => [key, 0]));
  const outgoing = new Map<string, number>(keys.map((key) => [key, 0]));
  for (const link of links) {
    outgoing.set(link.source, outgoing.get(link.source)! + link.value);
    incoming.set(link.target, incoming.get(link.target)! + link.value);
  }
  // The longest path to a node, by relaxing each flow as many times as there are nodes: the same answer on every machine.
  const depth = new Map<string, number>(keys.map((key) => [key, 0]));
  for (let pass = 0; pass < keys.length; pass++) {
    let moved = false;
    for (const link of links) {
      const next = depth.get(link.source)! + 1;
      if (next > depth.get(link.target)! && next < keys.length) {
        depth.set(link.target, next);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return keys.map((key) => ({
    key,
    name: (values && chartWords(values, key)) ?? key,
    depth: depth.get(key)!,
    value: Math.max(incoming.get(key)!, outgoing.get(key)!),
    color: values?.colors[key] ?? pinned[key],
  }));
}

/** The most nodes a column keeps before its smallest are gathered into one "Other"; the room a label needs is about a line. */
export const FLOW_COLUMN_NODES = 8;
/** A node under this share of its column's total is too thin to carry a label of its own. */
const FLOW_TINY_SHARE = 0.025;

/**
 * Gathers the smallest nodes of each column into one node ("Other" in that column), so every node that is left can be
 * named without its label touching another's: a column keeps `FLOW_COLUMN_NODES` at most, and a node under 2.5% of its
 * column is gathered with the others like it. A node the author mapped (`keep`) stays. Flows are added up, so what passes
 * through the diagram does not change. A name is kept apart per column by invisible characters, since a node is known by its name.
 */
export function groupSmallNodes(links: FlowLink[], other: string, keep: (key: string) => boolean = () => false): FlowLink[] {
  const nodes = flowNodes(links);
  const merge = new Map<string, string>();
  for (const depth of new Set(nodes.map((node) => node.depth))) {
    const column = nodes.filter((node) => node.depth === depth).sort((a, b) => b.value - a.value || naturalOrder(a.key, b.key));
    const total = column.reduce((sum, node) => sum + node.value, 0);
    const kept = column.filter((node) => keep(node.key)).length;
    const room = Math.max(1, FLOW_COLUMN_NODES - 1 - kept);
    let seen = 0;
    const small = column.filter((node) => {
      if (keep(node.key)) return false;
      seen += 1;
      return (column.length > FLOW_COLUMN_NODES && seen > room) || node.value < FLOW_TINY_SHARE * total;
    });
    if (small.length < 2) continue;
    const name = `${other}${"\u200b".repeat(depth)}`;
    for (const node of small) merge.set(node.key, name);
  }
  if (merge.size === 0) return links;
  const sums = new Map<string, FlowLink>();
  for (const link of links) {
    const source = merge.get(link.source) ?? link.source;
    const target = merge.get(link.target) ?? link.target;
    const key = `${source}\u0000${target}`;
    const have = sums.get(key);
    if (have) have.value += link.value;
    else sums.set(key, { source, target, value: link.value });
  }
  return [...sums.values()];
}

/** How solid a coloured ribbon is: enough that the widest is a colour and not a tint, little enough that ribbons that cross can both be seen. */
export const RIBBON_OPACITY = 0.38;
/** How solid a neutral ribbon is: a quiet tint of the muted text colour, so the diagram reads by width and label and not by hue. */
export const NEUTRAL_RIBBON_OPACITY = 0.14;

/** A node's label in rich text (`n` the name, `v` what passes through it): on one line where there is room, else the value under the name. */
const nodeText = (name: string, value: string, stacked = false) => `{n|${name}}${stacked ? "\n" : " "}{v|${value}}`;

/**
 * The series of a sankey. Colour carries one thing: a node the author mapped keeps its colour and the ribbons that reach
 * it take it (the later end of a ribbon when both are mapped, so a status at the end colours the flows into it), and every
 * other node and ribbon is drawn in a quiet neutral, so the diagram reads by width and name. Ribbons that cross stay
 * legible, and the one a pointer is on (or its neighbours) comes forward. Nodes keep one order, the largest first in
 * each column. Labels never lie over a ribbon: the first column is named to the left of its nodes and the last to the right,
 * outside the plot; the columns between are named on a chip of the surface colour that carries the text at AA. Each says what
 * passes through it, and a label that would touch another is left out (`hideOverlap`; the name stays in the tooltip and
 * the table). A long name is cut to fit (`fitFlow`).
 */
export function flowSeries(input: { name: string; links: FlowLink[]; nodes: FlowNode[]; yFormat?: AxisFormat; settings?: MarkSettings; labelWidth?: number }): Record<string, unknown> {
  const ink = input.settings?.ink;
  const write = labelNumber(input.yFormat, input.settings?.unit, labelScale(input.nodes.map((node) => node.value), input.settings?.compact));
  const last = Math.max(0, ...input.nodes.map((node) => node.depth));
  const byName = new Map(input.nodes.map((node) => [node.name, node]));
  // Largest first in each column, the nodes the author mapped (they carry a colour) before the grey ones.
  const ordered = [...input.nodes].sort((a, b) => a.depth - b.depth || Number(!!b.color) - Number(!!a.color) || b.value - a.value || naturalOrder(a.name, b.name));
  const mapped = (name: string) => byName.get(name)?.color;
  return {
    type: "sankey",
    name: input.name,
    left: 96,
    right: 96,
    top: 8,
    bottom: 8,
    nodeWidth: 12,
    nodeGap: 12,
    draggable: false,
    layoutIterations: 32,
    emphasis: { focus: "adjacency", lineStyle: { opacity: 0.7 } },
    blur: { lineStyle: { opacity: 0.08 }, itemStyle: { opacity: 0.35 } },
    // A ribbon is one colour, never a gradient between two (a purple into a green is grey), and a neutral one where neither end is mapped.
    lineStyle: { color: ink?.muted ?? "source", curveness: 0.5, opacity: NEUTRAL_RIBBON_OPACITY },
    label: {
      show: true,
      fontSize: LABEL_FONT,
      rich: { n: { fontSize: LABEL_FONT, ...(ink ? { color: ink.text } : {}) }, v: { fontSize: LABEL_FONT - 1, ...(ink ? { color: ink.muted } : {}) } },
      formatter: (point: { name: string }) => {
        const node = byName.get(point.name);
        return node ? nodeText(clip(node.name, input.labelWidth), write(node.value)) : point.name;
      },
    },
    // Names of the first and last columns that would touch are moved apart along the column (the order stays); a chip between columns that does not fit is left out.
    labelLayout: (params: { dataIndex?: number }) => ((ordered[params.dataIndex ?? 0]?.depth ?? 0) === 0 || (ordered[params.dataIndex ?? 0]?.depth ?? 0) === last ? { moveOverlap: "shiftY", minMargin: 2 } : { hideOverlap: true }),
    data: ordered.map((node) => ({
      name: node.name,
      ...(node.color ?? ink?.muted ? { itemStyle: { color: node.color ?? ink?.muted } } : {}),
      // The columns between are named on a ground of the surface colour, since ribbons leave and arrive on both sides.
      label: node.depth === 0 ? { position: "left" } : node.depth === last ? { position: "right" } : { position: "right", padding: [2, 4], borderRadius: 3, ...(ink ? { backgroundColor: ink.surface } : {}) },
    })),
    links: input.links.map((link) => {
      const color = mapped(link.target) ?? mapped(link.source);
      return { ...link, ...(color ? { lineStyle: { color, opacity: RIBBON_OPACITY } } : {}) };
    }),
  };
}

/** The height a column of nodes needs: a line and its air for each node of the fullest column, so a diagram with many nodes grows rather than squeezes. */
export const FLOW_NODE_HEIGHT = 28;
export function flowMinHeight(option: Record<string, unknown>): number {
  const series = (option.series as { data?: { name: string }[]; links?: FlowLink[] }[] | undefined)?.[0];
  if (!series?.links) return 0;
  const counts = new Map<number, number>();
  for (const node of flowNodes(series.links)) counts.set(node.depth, (counts.get(node.depth) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  return most > 6 ? most * FLOW_NODE_HEIGHT + 16 : 0;
}

/** A name cut to `width` characters-worth with an ellipsis; by letters here, by pixels once `fitFlow` has measured. */
function clip(name: string, characters = 26): string {
  return name.length <= characters ? name : `${name.slice(0, Math.max(1, characters - 1)).trimEnd()}…`;
}

/** What a pass wrote last on each chart. */
const applied = new WeakMap<object, string>();

/**
 * Sizes a sankey to its chart once it is laid out and after each resize. The margins outside the plot are as wide as the
 * names of the first and last columns need, up to a fifth of a narrow chart; the names of the columns between sit on chips
 * no wider than the space between one column of nodes and the next, so a chip never reaches the nodes beside it; names are
 * cut by their measured width; and in a narrow chart (under 560px) the value goes under the name and the nodes are thinner
 * and closer. The full names stay in the tooltip and the table.
 */
export function fitFlow(chart: MarkChart, built: Record<string, unknown>, context: { settings: MarkSettings; yFormat?: AxisFormat; measure?: (text: string) => number }): string | undefined {
  const series = (built.series as { data?: { name: string }[]; links?: FlowLink[] }[] | undefined)?.[0];
  const width = chart.getWidth?.();
  const measure = context.measure ?? measureWith(`${LABEL_FONT}px sans-serif`);
  if (!series?.data || !series.links || !width || !measure) return undefined;
  const nodes = flowNodes(series.links);
  const write = labelNumber(context.yFormat, context.settings.unit, labelScale(nodes.map((node) => node.value), context.settings.compact));
  const last = Math.max(0, ...nodes.map((node) => node.depth));
  const narrow = width < 560;
  const nodeWidth = narrow ? 10 : 14;
  const outsideMost = narrow ? width * 0.22 : Math.min(width * 0.22, 220);
  const plain = (text: string) => text.replace(/\{[nv]\|([^}]*)\}/g, "$1");
  // The text of a node at a width: the name cut to what is left of the width, the value after it or under it.
  const label = (node: { key: string; value: number }, room: number) => {
    const value = write(node.value);
    const rest = Math.max(measure("…"), narrow ? room : room - measure(` ${value}`));
    return nodeText(truncateLabel(node.key, rest, measure), value, narrow);
  };
  const widest = (select: (node: FlowNode) => boolean) => Math.min(outsideMost, Math.max(0, ...nodes.filter(select).map((node) => Math.max(...plain(label(node, outsideMost)).split("\n").map(measure))))) + 2 * GAP;
  const left = Math.ceil(widest((node) => node.depth === 0));
  const right = Math.ceil(widest((node) => node.depth === last && last > 0));
  // What is between one column of nodes and the next is where a chip may lie.
  const plot = Math.max(1, width - left - right - 24);
  const chip = Math.max(40, plot / Math.max(1, last) - nodeWidth - 6);
  const lines = new Map<string, string>();
  for (const node of nodes) lines.set(node.key, label(node, node.depth === 0 || node.depth === last ? outsideMost : chip));
  const key = `${left}|${right}|${nodeWidth}|${Math.round(chip)}|${[...lines.values()].join("/")}`;
  if (applied.get(chart) === key) return key;
  applied.set(chart, key);
  chart.setOption({
    series: [{ left: left + 12, right: right + 12, nodeWidth, labelLayout: narrow ? { hideOverlap: true } : (series as { labelLayout?: unknown }).labelLayout, nodeGap: narrow ? 8 : 14, label: { formatter: (point: { name: string }) => lines.get(point.name) ?? point.name } }],
  });
  return key;
}
