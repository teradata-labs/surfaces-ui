/** Names in the order a person would list them: "2" before "10". */
const naturalOrder = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

/** What the ordering needs of a flow: each node's column and size, and the flows between nodes (by the same key). */
export interface OrderNode {
  key: string;
  depth: number;
  value: number;
}
export interface OrderLink {
  source: string;
  target: string;
  value: number;
}

/** A flow drawn between two columns, as the places its ends have in their columns. A flow that spans columns is cut into one such piece per column it crosses. */
type Piece = { from: string; to: string; value: number };

/** The most sweeps of the order before the best so far stands; each is cheap, and a diagram this size settles in a few. */
const SWEEPS = 16;

/**
 * Splits every flow that spans more than one column into one piece per column, through stand-in nodes, so a ribbon that
 * passes a column is placed against the nodes there and the crossings it causes are counted.
 */
function layered(nodes: readonly OrderNode[], links: readonly OrderLink[]) {
  const depth = new Map(nodes.map((node) => [node.key, node.depth]));
  const columns: string[][] = [];
  const add = (key: string, at: number) => (columns[at] ??= []).push(key);
  for (const node of nodes) add(node.key, node.depth);
  const pieces: Piece[] = [];
  links.forEach((link, index) => {
    const from = depth.get(link.source);
    const to = depth.get(link.target);
    // A flow back upstream, or inside one column, has no place between columns.
    if (from === undefined || to === undefined || to <= from) return;
    let before = link.source;
    for (let at = from + 1; at < to; at++) {
      const stand = `\u0000${index}:${at}`;
      add(stand, at);
      pieces.push({ from: before, to: stand, value: link.value });
      before = stand;
    }
    pieces.push({ from: before, to: link.target, value: link.value });
  });
  for (let at = 0; at < columns.length; at++) columns[at] ??= [];
  return { columns, pieces };
}

/** How many pairs of ribbons between neighbouring columns cross, for an order of each column (keys, top to bottom). */
function crossingsOf(columns: readonly (readonly string[])[], pieces: readonly Piece[]): number {
  const place = new Map<string, number>();
  const column = new Map<string, number>();
  columns.forEach((keys, at) => keys.forEach((key, index) => (place.set(key, index), column.set(key, at))));
  const between = new Map<number, [number, number][]>();
  for (const piece of pieces) {
    const at = column.get(piece.from)!;
    const list = between.get(at) ?? [];
    list.push([place.get(piece.from)!, place.get(piece.to)!]);
    between.set(at, list);
  }
  let total = 0;
  for (const list of between.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        if ((a[0] - b[0]) * (a[1] - b[1]) < 0) total += 1;
      }
    }
  }
  return total;
}

/**
 * How many pairs of ribbons cross in a flow, for the order its columns are drawn in (`order`: node key to place in its
 * column, as `orderFlow` gives it; absent, the nodes in the order given). Ribbons that share a node never count as crossing.
 */
export function flowCrossings(nodes: readonly OrderNode[], links: readonly OrderLink[], order?: ReadonlyMap<string, number>): number {
  const { columns, pieces } = layered(nodes, links);
  if (order) {
    for (const keys of columns) keys.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  }
  return crossingsOf(columns, pieces);
}

/**
 * The order of the nodes in each column that leaves the fewest ribbons crossing: the largest first to start, then sweeps of the
 * weighted barycentre (each node moves to the mean place of the nodes it is joined to in the column beside it, by what flows
 * between them), left to right and back, The best order met stands, and the
 * same flows always give the same order. Returns each node's place in its column, 0 at the top (and that of each stand-in for a ribbon passing over a column).
 */
export function orderFlow(nodes: readonly OrderNode[], links: readonly OrderLink[]): Map<string, number> {
  const { columns, pieces } = layered(nodes, links);
  const size = new Map(nodes.map((node) => [node.key, node.value]));
  // Stand-ins weigh what flows through them.
  for (const piece of pieces) if (!size.has(piece.to) || piece.to.startsWith("\u0000")) size.set(piece.to, (size.get(piece.to) ?? 0) + piece.value);
  for (const keys of columns) keys.sort((a, b) => size.get(b)! - size.get(a)! || naturalOrder(a, b));
  const before = new Map<string, { key: string; value: number }[]>();
  const after = new Map<string, { key: string; value: number }[]>();
  for (const piece of pieces) {
    (before.get(piece.to) ?? before.set(piece.to, []).get(piece.to)!).push({ key: piece.from, value: piece.value });
    (after.get(piece.from) ?? after.set(piece.from, []).get(piece.from)!).push({ key: piece.to, value: piece.value });
  }
  const sweep = (at: number, joined: Map<string, { key: string; value: number }[]>) => {
    const keys = columns[at]!;
    const place = new Map<string, number>();
    columns.forEach((list) => list.forEach((key, index) => place.set(key, index)));
    const centre = new Map(
      keys.map((key, index) => {
        const ends = joined.get(key) ?? [];
        const weight = ends.reduce((sum, end) => sum + end.value, 0);
        // A node with nothing beside it keeps its place.
        return [key, weight > 0 ? ends.reduce((sum, end) => sum + place.get(end.key)! * end.value, 0) / weight : index] as const;
      }),
    );
    const was = new Map(keys.map((key, index) => [key, index]));
    keys.sort((a, b) => centre.get(a)! - centre.get(b)! || was.get(a)! - was.get(b)!);
  };
  const snapshot = () => columns.map((keys) => [...keys]);
  let best = snapshot();
  let fewest = crossingsOf(columns, pieces);
  for (let round = 0; round < SWEEPS && fewest > 0; round++) {
    if (round % 2 === 0) for (let at = 1; at < columns.length; at++) sweep(at, before);
    else for (let at = columns.length - 2; at >= 0; at--) sweep(at, after);
    const now = crossingsOf(columns, pieces);
    if (now < fewest) {
      fewest = now;
      best = snapshot();
    }
  }
  columns.forEach((keys, at) => keys.splice(0, keys.length, ...best[at]!));
  const order = new Map<string, number>();
  // Stand-ins for a ribbon's passing over a column are placed too (their keys start with a null character), so the order says where it runs.
  for (const keys of columns) keys.forEach((key, index) => order.set(key, index));
  return order;
}

/**
 * The column each node of a set of flows is drawn in: the longest path to it, and the last column for a node nothing
 * leaves (as the chart aligns them). Worked out by relaxing each flow, so the answer is the same on every machine.
 */
export function flowDepths(links: readonly OrderLink[]): Map<string, number> {
  const keys = [...new Set(links.flatMap((link) => [link.source, link.target]))];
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
  const farthest = Math.max(0, ...depth.values());
  const leaves = new Set(links.map((link) => link.source));
  for (const key of keys) if (!leaves.has(key)) depth.set(key, farthest);
  return depth;
}
