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
  /** Its colour, and so its ribbons': from the `values` map when it lists the node, else the theme's categorical colours in order. */
  color?: string;
}

/**
 * The nodes of a set of flows with the column each belongs to, what passes through each and its colour. A flow back
 * to a node already upstream (a loop) cannot be drawn by ECharts and is left out of the depths, not the totals.
 */
export function flowNodes(links: FlowLink[], values?: ChartValues, palette?: readonly string[], pinned: Record<string, string> = {}): FlowNode[] {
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
  // A node the map does not colour takes the next palette colour the map leaves, in the order of the columns and then the names, never the
  // order the rows arrived in: the same node is the same colour whatever else is drawn, and the nodes of one column are all different.
  const fixed = (key: string) => values?.colors[key] ?? pinned[key];
  const taken = keys.map(fixed).filter(Boolean);
  const free = palette ? palette.filter((colour) => !taken.includes(colour) && !Object.values(values?.colors ?? {}).includes(colour)) : [];
  const unlisted = keys.filter((key) => !fixed(key)).sort((a, b) => depth.get(a)! - depth.get(b)! || naturalOrder(a, b));
  const slot = new Map(unlisted.map((key, place) => [key, free.length ? free[place % free.length] : undefined]));
  return keys.map((key) => ({
    key,
    name: (values && chartWords(values, key)) ?? key,
    depth: depth.get(key)!,
    value: Math.max(incoming.get(key)!, outgoing.get(key)!),
    color: fixed(key) ?? slot.get(key),
  }));
}

/** How solid the ribbons are: enough that the biggest flow is a colour and not a tint, little enough that ribbons that cross can both be seen. */
export const RIBBON_OPACITY = 0.45;

/** A node's label in rich text (`n` the name, `v` what passes through it): on one line where there is room, else the value under the name. */
const nodeText = (name: string, value: string, stacked = false) => `{n|${name}}${stacked ? "\n" : " "}{v|${value}}`;

/**
 * The series of a sankey. Ribbons take the colour of the node they leave, faint enough that those that cross stay
 * legible, and the one a pointer is on (or its neighbours) comes forward. Labels never lie over a ribbon: the first
 * column is named to the left of its nodes and the last to the right, outside the plot; the columns between are named
 * on a chip of the surface colour that carries the text at AA. Each says what passes through it. A long name is cut
 * to fit (`fitFlow`), and stays whole in the tooltip and the table.
 */
export function flowSeries(input: { name: string; links: FlowLink[]; nodes: FlowNode[]; yFormat?: AxisFormat; settings?: MarkSettings; labelWidth?: number }): Record<string, unknown> {
  const ink = input.settings?.ink;
  const write = labelNumber(input.yFormat, input.settings?.unit, labelScale(input.nodes.map((node) => node.value)));
  const last = Math.max(0, ...input.nodes.map((node) => node.depth));
  const byName = new Map(input.nodes.map((node) => [node.name, node]));
  return {
    type: "sankey",
    name: input.name,
    left: 96,
    right: 96,
    top: 8,
    bottom: 8,
    nodeWidth: 12,
    nodeGap: 8,
    draggable: false,
    layoutIterations: 32,
    emphasis: { focus: "adjacency", lineStyle: { opacity: 0.7 } },
    blur: { lineStyle: { opacity: 0.08 }, itemStyle: { opacity: 0.35 } },
    // By the node they leave, at 0.45: at 0.3 the biggest source's ribbons were a pale wash over the chart; "gradient" (source to target) was tried
    // and turns every ribbon between two hues to mud (a purple into a green is grey), where a ribbon in one colour can be followed to its end.
    lineStyle: { color: "source", curveness: 0.5, opacity: RIBBON_OPACITY },
    label: {
      show: true,
      fontSize: LABEL_FONT,
      rich: { n: { fontSize: LABEL_FONT, ...(ink ? { color: ink.text } : {}) }, v: { fontSize: LABEL_FONT - 1, ...(ink ? { color: ink.muted } : {}) } },
      formatter: (point: { name: string }) => {
        const node = byName.get(point.name);
        return node ? nodeText(clip(node.name, input.labelWidth), write(node.value)) : point.name;
      },
    },
    data: input.nodes.map((node) => ({
      name: node.name,
      ...(node.color ? { itemStyle: { color: node.color } } : {}),
      // The columns between are named on a ground of the surface colour, since ribbons leave and arrive on both sides.
      label: node.depth === 0 ? { position: "left" } : node.depth === last ? { position: "right" } : { position: "right", padding: [2, 4], borderRadius: 3, ...(ink ? { backgroundColor: ink.surface } : {}) },
    })),
    links: input.links.map((link) => ({ ...link })),
  };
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
  const write = labelNumber(context.yFormat, context.settings.unit, labelScale(nodes.map((node) => node.value)));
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
    series: [{ left: left + 12, right: right + 12, nodeWidth, nodeGap: narrow ? 6 : 10, label: { formatter: (point: { name: string }) => lines.get(point.name) ?? point.name } }],
  });
  return key;
}
