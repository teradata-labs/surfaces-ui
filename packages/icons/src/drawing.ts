/** The shapes a drawing may be made of. */
export type IconTag = "path" | "circle" | "ellipse" | "line" | "polyline" | "polygon" | "rect";

/** One part of a drawing: a shape and its geometry, on a 24 by 24 grid. */
export type IconNode = readonly [tag: IconTag, attributes: Readonly<Record<string, string>>];

/** One icon as plain data. It holds geometry only; the line weight, the caps and the colour are the Icon component's. */
export interface IconDrawing {
  name: string;
  nodes: readonly IconNode[];
}
