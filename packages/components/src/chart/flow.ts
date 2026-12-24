import { type ChartValues, chartWords } from "../data/values.js";
import { LABEL_FONT, type MarkChart, type MarkSettings, GAP, labelNumber, labelScale, measureWith } from "./marks.js";
import { truncateLabel } from "./labels.js";
import { type AxisFormat, isNoValue, naturalOrder } from "./option.js";
import { orderFlow } from "./flowOrder.js";
import { contrast } from "@surfaces-ui/tokens";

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
  const outgoingCount = new Map<string, number>(keys.map((key) => [key, 0]));
  for (const link of links) {
    outgoingCount.set(link.source, outgoingCount.get(link.source)! + 1);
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
  // A node with nothing leaving it is drawn in the last column (ECharts' "justify" alignment), so its label and its place in the order agree with where it is drawn.
  const farthest = Math.max(0, ...depth.values());
  for (const key of keys) if (outgoingCount.get(key) === 0 && incoming.get(key)! > 0) depth.set(key, farthest);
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
  return foldSmallNodes(links, other, keep).links;
}

/** `groupSmallNodes`, and how many nodes it gathered into an "Other" (none when the flows are as they were). */
export function foldSmallNodes(links: FlowLink[], other: string, keep: (key: string) => boolean = () => false): { links: FlowLink[]; folded: number } {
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
  if (merge.size === 0) return { links, folded: 0 };
  const sums = new Map<string, FlowLink>();
  for (const link of links) {
    const source = merge.get(link.source) ?? link.source;
    const target = merge.get(link.target) ?? link.target;
    const key = `${source}\u0000${target}`;
    const have = sums.get(key);
    if (have) have.value += link.value;
    else sums.set(key, { source, target, value: link.value });
  }
  return { links: [...sums.values()], folded: merge.size };
}

/** How solid a coloured ribbon is at least: enough that the widest is a colour and not a tint, little enough that ribbons that cross can both be seen. */
export const RIBBON_OPACITY = 0.38;
/** The most solid a ribbon is made to meet its contrast: past this, ribbons that cross hide one another. */
export const RIBBON_OPACITY_MAX = 0.62;
/** The contrast a ribbon has against the ground it is drawn on (WCAG 2.2, 1.4.11: what a graphic needs to be told apart). */
export const RIBBON_CONTRAST = 3;
/** How solid a neutral ribbon is: a quiet tint of the muted text colour, so the diagram reads by width and label and not by hue. */
export const NEUTRAL_RIBBON_OPACITY = 0.14;

/**
 * How solid a ribbon of `color` is: the least opacity (from `RIBBON_OPACITY`, in steps, to `RIBBON_OPACITY_MAX`) at which
 * it reaches 3:1 against the `ground` it is drawn on. A colour that never does is drawn at the most. Without a ground to
 * measure against, the least.
 */
export function ribbonOpacity(color: string, ground?: string): number {
  if (!ground) return RIBBON_OPACITY;
  for (let alpha = RIBBON_OPACITY; alpha < RIBBON_OPACITY_MAX; alpha = Math.round((alpha + 0.02) * 100) / 100) {
    // Laid over the ground as a screen blends them, channel by channel (a colour that is not a six-digit hex colour cannot be measured: the least).
    if (!/^#[0-9a-f]{6}$/i.test(color) || !/^#[0-9a-f]{6}$/i.test(ground)) return RIBBON_OPACITY;
    const mix = [1, 3, 5].map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * alpha + parseInt(ground.slice(at, at + 2), 16) * (1 - alpha)).toString(16).padStart(2, "0"));
    if (contrast(`#${mix.join("")}`, ground) >= RIBBON_CONTRAST) return alpha;
  }
  return RIBBON_OPACITY_MAX;
}

/**
 * The column whose nodes carry the colour where the author mapped none: one with at least two nodes and no more than the
 * theme has colours, the middle one first so that the ribbons on both sides of it are coloured by it (a flow of three
 * columns is read by what passes through the middle), and of the others the one with fewest nodes. `undefined` when no
 * column has a colour for each node, or the flow has one column: the ribbons are neutral then, and say so by being quiet.
 */
export function colourColumn(nodes: readonly FlowNode[], colours: number): number | undefined {
  const last = Math.max(0, ...nodes.map((node) => node.depth));
  if (last === 0 || colours === 0) return undefined;
  const sizes = Array.from({ length: last + 1 }, (_, depth) => nodes.filter((node) => node.depth === depth).length);
  const fits = sizes.flatMap((count, depth) => (count >= 2 && count <= colours ? [depth] : []));
  const inner = fits.filter((depth) => depth > 0 && depth < last);
  const pool = inner.length > 0 ? inner : fits;
  return [...pool].sort((a, b) => Math.abs(a - last / 2) - Math.abs(b - last / 2) || sizes[a]! - sizes[b]! || a - b)[0];
}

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
export function flowSeries(input: { name: string; links: FlowLink[]; nodes: FlowNode[]; yFormat?: AxisFormat; settings?: MarkSettings; labelWidth?: number; palette?: string[]; surface?: string; folded?: number }): Record<string, unknown> {
  const ink = input.settings?.ink;
  const write = labelNumber(input.yFormat, input.settings?.unit, labelScale(input.nodes.map((node) => node.value), input.settings?.compact));
  const last = Math.max(0, ...input.nodes.map((node) => node.depth));
  const byName = new Map(input.nodes.map((node) => [node.name, node]));
  // The nodes of each column in the order that leaves the fewest ribbons crossing, so a ribbon runs to its neighbour and not across the diagram.
  const place = orderFlow(input.nodes.map((node) => ({ key: node.name, depth: node.depth, value: node.value })), input.links);
  // A node with no value is last in its column, however it was placed.
  const ordered = [...input.nodes].sort((a, b) => a.depth - b.depth || Number(isNoValue(a.name)) - Number(isNoValue(b.name)) || place.get(a.name)! - place.get(b.name)!);
  // Colour carries one thing. A node the author mapped (or the page pinned: another chart draws it too) keeps its colour; with none mapped,
  // the nodes of one column take the theme's colours by size, and every other node is neutral.
  const tint = new Map<string, string>();
  for (const node of input.nodes) if (node.color) tint.set(node.name, node.color);
  if (tint.size === 0 && input.palette?.length) {
    const column = colourColumn(input.nodes, input.palette.length);
    if (column !== undefined) {
      input.nodes
        .filter((node) => node.depth === column)
        .sort((a, b) => b.value - a.value || naturalOrder(a.name, b.name))
        .forEach((node, index) => tint.set(node.name, input.palette![index % input.palette!.length]!));
    }
  }
  const mapped = (name: string) => tint.get(name);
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
    ...(input.folded ? { sfGrouped: input.folded } : {}),
    emphasis: { focus: "adjacency", lineStyle: { opacity: 0.7 } },
    blur: { lineStyle: { opacity: 0.08 }, itemStyle: { opacity: 0.35 } },
    // A ribbon is one colour, never a gradient between two (a purple into a green is grey), and a neutral one where neither end is coloured.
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
      ...(mapped(node.name) ?? ink?.muted ? { itemStyle: { color: mapped(node.name) ?? ink?.muted } } : {}),
      // The columns between are named on a ground of the surface colour, since ribbons leave and arrive on both sides.
      label: node.depth === 0 ? { position: "left" } : node.depth === last ? { position: "right" } : { position: "right", padding: [2, 4], borderRadius: 3, ...(ink ? { backgroundColor: ink.surface } : {}) },
    })),
    links: input.links.map((link) => {
      const color = mapped(link.target) ?? mapped(link.source);
      return { ...link, ...(color ? { lineStyle: { color, opacity: ribbonOpacity(color, input.surface ?? ink?.surface) } } : {}) };
    }),
  };
}

/** The height a column of nodes needs: a line and its air for each node of the fullest column, so a diagram with many nodes grows rather than squeezes. */
export const FLOW_NODE_HEIGHT = 28;
/** A flow is drawn at least this wide for its height (width over height), so a diagram across a wide card is not a thin strip, and at most `FLOW_MAX_HEIGHT` tall. */
export const FLOW_ASPECT = "5 / 2";
export const FLOW_MAX_HEIGHT = 520;
export function flowMinHeight(option: Record<string, unknown>): number {
  const series = (option.series as { data?: { name: string }[]; links?: FlowLink[] }[] | undefined)?.[0];
  if (!series?.links) return 0;
  const counts = new Map<number, number>();
  for (const node of flowNodes(series.links)) counts.set(node.depth, (counts.get(node.depth) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  return most * FLOW_NODE_HEIGHT + 16;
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
